import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ShippingService } from '../shipping/shipping.service';
import type { CreateShipmentDto, UpdateShipmentDto } from './orders.dto';
import { OrdersService } from './orders.service';
import { presentOrder } from './orders.presenter';

@Injectable()
export class ShipmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shipping: ShippingService,
    private readonly orders: OrdersService,
  ) {}

  /**
   * Saisie du numéro de suivi :
   *  1. choix du transporteur (liste gérée par la cliente) ;
   *  2. lien de suivi construit depuis le modèle d'URL du transporteur (ou lien libre pour « Autre ») ;
   *  3. e-mail + notification « Votre colis est en route » à l'acheteuse, immédiatement.
   * Plusieurs colis et expéditions partielles sont gérés ; la commande passe à « Expédiée » quand tout est parti.
   */
  async create(tenantId: string, orderId: string, dto: CreateShipmentDto, actorId?: string) {
    const order = await this.prisma.order.findFirst({ where: { id: orderId, tenantId }, include: { items: true, shipments: true } });
    if (!order) throw new NotFoundException('Commande introuvable');
    if (!['PAID', 'PREPARING', 'SHIPPED'].includes(order.status)) throw new BadRequestException('Cette commande ne peut pas être expédiée dans son état actuel');

    const carrier = await this.prisma.carrier.findFirst({ where: { id: dto.carrierId, tenantId } });
    if (!carrier) throw new BadRequestException('Transporteur inconnu');
    const trackingNumber = dto.trackingNumber.replace(/\s+/g, '').toUpperCase();
    if (trackingNumber.length < 4) throw new BadRequestException('Numéro de suivi trop court');
    const trackingUrl = this.shipping.buildTrackingUrl(carrier, trackingNumber, dto.trackingUrl);

    // Quantités restant à expédier par article
    const shippedQty = new Map<string, number>();
    for (const s of order.shipments) {
      const items = s.items as { orderItemId: string; quantity: number }[];
      if (!items.length) order.items.forEach((i) => shippedQty.set(i.id, i.quantity));
      for (const it of items) shippedQty.set(it.orderItemId, (shippedQty.get(it.orderItemId) ?? 0) + it.quantity);
    }
    const remaining = order.items.map((i) => ({ id: i.id, left: i.quantity - (shippedQty.get(i.id) ?? 0) }));
    if (remaining.every((r) => r.left <= 0)) throw new BadRequestException('Tous les articles de cette commande sont déjà expédiés');

    let items: { orderItemId: string; quantity: number }[];
    if (dto.items?.length) {
      for (const it of dto.items) {
        const line = remaining.find((r) => r.id === it.orderItemId);
        if (!line) throw new BadRequestException('Article inconnu pour cette commande');
        if (it.quantity > line.left) throw new BadRequestException('Quantité supérieure à ce qui reste à expédier');
      }
      items = dto.items;
    } else {
      items = remaining.filter((r) => r.left > 0).map((r) => ({ orderItemId: r.id, quantity: r.left }));
    }

    const fullyShipped = remaining.every((r) => {
      const now = items.find((i) => i.orderItemId === r.id)?.quantity ?? 0;
      return r.left - now <= 0;
    });

    const shipment = await this.prisma.$transaction(async (tx) => {
      const created = await tx.shipment.create({
        data: {
          tenantId,
          orderId,
          carrierId: carrier.id,
          carrierName: carrier.name,
          trackingNumber,
          trackingUrl,
          items: (fullyShipped && !order.shipments.length ? [] : items) as unknown as Prisma.InputJsonValue,
          note: dto.note,
        },
      });
      await tx.order.update({
        where: { id: orderId },
        data: {
          status: fullyShipped ? 'SHIPPED' : 'PREPARING',
          ...(fullyShipped ? { shippedAt: new Date() } : {}),
          events: {
            create: [
              { type: 'SHIPPED', userId: actorId, data: { carrier: carrier.name, trackingNumber, partial: !fullyShipped } },
              ...(order.status === 'PAID' && !fullyShipped ? [{ type: 'STATUS', userId: actorId, data: { from: 'PAID', to: 'PREPARING' } }] : []),
            ],
          },
        },
      });
      return created;
    });

    if (dto.notifyCustomer !== false) await this.notifyShipped(orderId, shipment.id);
    return presentOrder(await this.orders.loadFull(orderId), { admin: true });
  }

  /** Correction d'un numéro saisi par erreur ; la cliente peut être re-notifiée avec le bon lien */
  async update(tenantId: string, shipmentId: string, dto: UpdateShipmentDto) {
    const shipment = await this.prisma.shipment.findFirst({ where: { id: shipmentId, tenantId } });
    if (!shipment) throw new NotFoundException('Colis introuvable');
    const carrier = dto.carrierId ? await this.prisma.carrier.findFirst({ where: { id: dto.carrierId, tenantId } }) : shipment.carrierId ? await this.prisma.carrier.findUnique({ where: { id: shipment.carrierId } }) : null;
    if (dto.carrierId && !carrier) throw new BadRequestException('Transporteur inconnu');
    const trackingNumber = dto.trackingNumber ? dto.trackingNumber.replace(/\s+/g, '').toUpperCase() : shipment.trackingNumber;
    const trackingUrl = this.shipping.buildTrackingUrl(carrier, trackingNumber, dto.trackingUrl) ?? shipment.trackingUrl;
    await this.prisma.shipment.update({
      where: { id: shipmentId },
      data: { carrierId: carrier?.id, carrierName: carrier?.name ?? shipment.carrierName, trackingNumber, trackingUrl, note: dto.note ?? shipment.note },
    });
    if (dto.resendNotification) await this.notifyShipped(shipment.orderId, shipmentId);
    return presentOrder(await this.orders.loadFull(shipment.orderId), { admin: true });
  }

  /** Suppression d'un colis saisi par erreur : la commande revient à « En préparation » s'il n'y en a plus */
  async remove(tenantId: string, shipmentId: string, actorId?: string) {
    const shipment = await this.prisma.shipment.findFirst({ where: { id: shipmentId, tenantId }, include: { order: true } });
    if (!shipment) throw new NotFoundException('Colis introuvable');
    if (shipment.order.status === 'DELIVERED') throw new BadRequestException('Commande déjà livrée');
    await this.prisma.$transaction(async (tx) => {
      await tx.shipment.delete({ where: { id: shipmentId } });
      await tx.order.update({
        where: { id: shipment.orderId },
        data: { status: 'PREPARING', shippedAt: null, events: { create: { type: 'SHIPMENT_REMOVED', userId: actorId, data: { trackingNumber: shipment.trackingNumber } } } },
      });
    });
    return presentOrder(await this.orders.loadFull(shipment.orderId), { admin: true });
  }

  /** Marquage « Livré » manuel d'un colis ; la commande passe à « Livrée » quand tous les colis le sont */
  async markDelivered(tenantId: string, shipmentId: string, actorId?: string) {
    const shipment = await this.prisma.shipment.findFirst({ where: { id: shipmentId, tenantId } });
    if (!shipment) throw new NotFoundException('Colis introuvable');
    await this.prisma.shipment.update({ where: { id: shipmentId }, data: { status: 'DELIVERED', deliveredAt: new Date() } });
    const pending = await this.prisma.shipment.count({ where: { orderId: shipment.orderId, status: { not: 'DELIVERED' } } });
    const order = await this.prisma.order.findUniqueOrThrow({ where: { id: shipment.orderId } });
    if (!pending && order.status === 'SHIPPED') return this.orders.setStatus(tenantId, shipment.orderId, 'DELIVERED', actorId);
    return presentOrder(await this.orders.loadFull(shipment.orderId), { admin: true });
  }

  /** Expédie plusieurs commandes d'un coup (même transporteur, numéros saisis un à un côté admin) */
  async bulkMarkPreparing(tenantId: string, orderIds: string[], actorId?: string) {
    let updated = 0;
    for (const id of orderIds) {
      try {
        await this.orders.setStatus(tenantId, id, 'PREPARING', actorId);
        updated++;
      } catch {
        /* commande déjà en préparation : ignorée */
      }
    }
    return { updated };
  }

  private async notifyShipped(orderId: string, shipmentId: string) {
    const order = await this.orders.loadFull(orderId);
    const shipment = order.shipments?.find((s) => s.id === shipmentId);
    if (!shipment) return;
    await this.orders.notifyCustomer(
      order,
      'order.shipped',
      { shipment: { carrierName: shipment.carrierName, trackingNumber: shipment.trackingNumber, trackingUrl: shipment.trackingUrl } },
      { category: 'orders' },
    );
  }
}
