import { BadGatewayException, BadRequestException, ConflictException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { CreateShipmentDto } from '../orders/orders.dto';
import { ShipmentsService } from '../orders/shipments.service';
import { authHeader, carrierSlug, parcelWeightGrams, parseAnnounce, parseOptions, remainingItems, sendcloudErrorMessage, sendcloudWeight, toSendcloudAddress } from './sendcloud.logic';

const API = 'https://panel.sendcloud.sc/api/v3';

/**
 * Sendcloud (étiquettes multi-transporteurs : Colissimo, Chronopost, Mondial Relay…).
 * Clés dans les variables d'environnement du serveur (jamais dans le code ni la base) :
 *   SENDCLOUD_PUBLIC_KEY, SENDCLOUD_SECRET_KEY   — Sendcloud → Réglages → Intégrations → Sendcloud API
 *   SENDCLOUD_SENDER_ADDRESS_ID (facultatif)     — sinon la première adresse d'expédition du compte
 *   SENDCLOUD_FROM_COUNTRY / SENDCLOUD_FROM_POSTAL_CODE (facultatifs) — affinent les prix proposés (FR / 78440)
 *   SENDCLOUD_WEBHOOK_SECRET (facultatif)        — sinon la clé secrète ci-dessus signe aussi les webhooks
 */
@Injectable()
export class SendcloudService {
  private readonly logger = new Logger('Sendcloud');
  private readonly inFlight = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly shipments: ShipmentsService,
  ) {}

  private get publicKey() {
    return (process.env.SENDCLOUD_PUBLIC_KEY ?? '').trim();
  }
  private get secretKey() {
    return (process.env.SENDCLOUD_SECRET_KEY ?? '').trim();
  }
  get webhookSecret() {
    return (process.env.SENDCLOUD_WEBHOOK_SECRET ?? '').trim() || this.secretKey;
  }
  isConfigured() {
    return !!this.publicKey && !!this.secretKey;
  }

  private async call(method: 'GET' | 'POST', path: string, body?: unknown, accept = 'application/json'): Promise<{ status: number; json: unknown; buffer?: Buffer }> {
    if (!this.isConfigured()) throw new ServiceUnavailableException('Sendcloud n’est pas configuré sur le serveur');
    let res: Response;
    try {
      res = await fetch(`${API}${path}`, {
        method,
        headers: { Authorization: authHeader(this.publicKey, this.secretKey), Accept: accept, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(25_000),
      });
    } catch (e) {
      this.logger.warn(`Sendcloud injoignable : ${(e as Error).message}`);
      throw new BadGatewayException('Sendcloud ne répond pas pour le moment, réessayez dans un instant');
    }
    if (accept !== 'application/json' && res.ok) return { status: res.status, json: null, buffer: Buffer.from(await res.arrayBuffer()) };
    const json = await res.json().catch(() => null);
    return { status: res.status, json };
  }

  private async senderAddressId(): Promise<number> {
    const fixed = Number(process.env.SENDCLOUD_SENDER_ADDRESS_ID);
    if (Number.isInteger(fixed) && fixed > 0) return fixed;
    const { status, json } = await this.call('GET', '/addresses/sender-addresses?page_size=10');
    const first = (json as { data?: { id?: number }[] } | null)?.data?.[0];
    if (status >= 400 || !first?.id) throw new BadRequestException('Aucune adresse d’expédition dans Sendcloud : ajoutez-en une dans Réglages → Adresses d’expédition');
    return first.id;
  }

  private async loadOrder(tenantId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({ where: { id: orderId, tenantId }, include: { items: true, shipments: true } });
    if (!order) throw new NotFoundException('Commande introuvable');
    if (!['PAID', 'PREPARING', 'SHIPPED'].includes(order.status)) throw new BadRequestException('Cette commande ne peut pas être expédiée dans son état actuel');
    const left = remainingItems(order.items, order.shipments);
    if (!left.length) throw new BadRequestException('Tous les articles de cette commande sont déjà expédiés');
    return { order, left };
  }

  /** Transporteurs et tarifs Sendcloud disponibles pour cette commande (adresse + poids) */
  async options(tenantId: string, orderId: string, weightGrams?: number) {
    const { order, left } = await this.loadOrder(tenantId, orderId);
    const grams = weightGrams && weightGrams > 0 ? weightGrams : parcelWeightGrams(left);
    const to = toSendcloudAddress(order.shippingAddress as Record<string, unknown>, order.email);
    const body = {
      from_address: { country_code: (process.env.SENDCLOUD_FROM_COUNTRY || 'FR').toUpperCase(), ...(process.env.SENDCLOUD_FROM_POSTAL_CODE ? { postal_code: process.env.SENDCLOUD_FROM_POSTAL_CODE } : {}) },
      to_address: { country_code: to.country_code, postal_code: to.postal_code, city: to.city, address_line_1: to.address_line_1 },
      parcels: [{ weight: sendcloudWeight(grams) }],
      functionalities: { b2c: true },
      calculate_quotes: true,
    };
    const { status, json } = await this.call('POST', '/shipping-options', body);
    if (status >= 400) throw new BadGatewayException(sendcloudErrorMessage(status, json));
    return { weightGrams: Math.max(100, Math.round(grams)), options: parseOptions(json) };
  }

  /**
   * Achète l'étiquette chez Sendcloud puis enregistre le colis (même circuit que la saisie manuelle :
   * lien de suivi, e-mail « Votre colis est en route », statut de la commande).
   */
  async createLabel(tenantId: string, orderId: string, input: { shippingOptionCode: string; contractId: number; weightGrams?: number; notifyCustomer?: boolean }, actorId?: string) {
    const { order, left } = await this.loadOrder(tenantId, orderId);
    if (this.inFlight.has(orderId)) throw new ConflictException('Une étiquette est déjà en cours de création pour cette commande');
    this.inFlight.add(orderId);
    try {
      const grams = input.weightGrams && input.weightGrams > 0 ? input.weightGrams : parcelWeightGrams(left);
      const body = {
        from_address: { sender_address_id: await this.senderAddressId() },
        to_address: toSendcloudAddress(order.shippingAddress as Record<string, unknown>, order.email),
        ship_with: { type: 'shipping_option_code', properties: { shipping_option_code: input.shippingOptionCode, contract_id: input.contractId } },
        parcels: [{ weight: sendcloudWeight(grams) }],
        order_number: order.number,
        total_order_price: { value: (order.totalCents / 100).toFixed(2), currency: order.currency || 'EUR' },
        // Un même appui deux fois (réseau lent) ne rachète pas une deuxième étiquette
        external_reference_id: `${order.id}-${order.shipments.length}`,
      };
      const { status, json } = await this.call('POST', '/shipments/announce', body);
      if (status >= 400 && status !== 409) throw new BadRequestException(sendcloudErrorMessage(status, json));
      const label = parseAnnounce(json);
      if (!label.trackingNumber) throw new BadGatewayException(label.errors[0] ? `Sendcloud : ${label.errors[0]}` : 'Sendcloud n’a pas renvoyé de numéro de suivi');

      const carrier = await this.carrierFor(tenantId, label.carrierCode, label.carrierName);
      const dto: Partial<CreateShipmentDto> = { carrierId: carrier.id, trackingNumber: label.trackingNumber, notifyCustomer: input.notifyCustomer !== false, ...(label.trackingUrl ? { trackingUrl: label.trackingUrl } : {}) };
      try {
        const saved = await this.shipments.create(tenantId, orderId, dto as CreateShipmentDto, actorId);
        await this.prisma.orderEvent.create({ data: { orderId, type: 'SENDCLOUD_LABEL', userId: actorId, data: { parcelId: label.parcelId, shipmentId: label.shipmentId, trackingNumber: label.trackingNumber.replace(/\s+/g, '').toUpperCase(), carrier: label.carrierName } } });
        return saved;
      } catch (e) {
        // L'étiquette est achetée : on garde la trace pour ne pas la perdre
        this.logger.error(`Étiquette ${label.trackingNumber} créée chez Sendcloud mais colis non enregistré (commande ${order.number}) : ${(e as Error).message}`);
        await this.prisma.orderEvent.create({ data: { orderId, type: 'SENDCLOUD_LABEL', userId: actorId, data: { parcelId: label.parcelId, shipmentId: label.shipmentId, trackingNumber: label.trackingNumber, carrier: label.carrierName, unsaved: true } } }).catch(() => undefined);
        throw new BadGatewayException(`L’étiquette a bien été créée chez Sendcloud (suivi ${label.trackingNumber}) mais le colis n’a pas pu être enregistré : ${(e as Error).message}. Saisissez ce numéro à la main avec « Ajouter un colis ».`);
      }
    } finally {
      this.inFlight.delete(orderId);
    }
  }

  /** Transporteur de la boutique correspondant à celui de Sendcloud (créé au besoin) */
  private async carrierFor(tenantId: string, code: string, name: string) {
    const slug = carrierSlug(code || name);
    const found = await this.prisma.carrier.findFirst({ where: { tenantId, code: slug } });
    if (found) return found;
    return this.prisma.carrier.create({ data: { tenantId, code: slug, name: name || slug, isActive: true, position: 99 } });
  }

  /** Étiquette PDF d'un colis créé via Sendcloud */
  async labelPdf(tenantId: string, shipmentId: string): Promise<{ buffer: Buffer; filename: string }> {
    const shipment = await this.prisma.shipment.findFirst({ where: { id: shipmentId, tenantId } });
    if (!shipment) throw new NotFoundException('Colis introuvable');
    const event = await this.prisma.orderEvent.findFirst({
      where: { orderId: shipment.orderId, type: 'SENDCLOUD_LABEL', data: { path: ['trackingNumber'], equals: shipment.trackingNumber } },
      orderBy: { createdAt: 'desc' },
    });
    const parcelId = (event?.data as { parcelId?: number } | null)?.parcelId;
    if (!parcelId) throw new NotFoundException('Ce colis n’a pas été créé avec Sendcloud : pas d’étiquette à télécharger ici');
    const { status, json, buffer } = await this.call('GET', `/parcels/${parcelId}/documents/label`, undefined, 'application/pdf');
    if (!buffer) throw new BadGatewayException(sendcloudErrorMessage(status, json));
    return { buffer, filename: `etiquette-${shipment.trackingNumber}.pdf` };
  }

  /** Webhook « parcel_status_changed » : colis livré → colis et commande passent à « Livré » */
  async markDeliveredByTracking(trackingNumber: string): Promise<boolean> {
    const tracking = trackingNumber.replace(/\s+/g, '').toUpperCase();
    const shipment = await this.prisma.shipment.findFirst({ where: { trackingNumber: tracking, status: { not: 'DELIVERED' } } });
    if (!shipment) return false;
    await this.shipments.markDelivered(shipment.tenantId, shipment.id);
    return true;
  }
}
