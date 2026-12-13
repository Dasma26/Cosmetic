import { Injectable, NotFoundException } from '@nestjs/common';
import type { Carrier, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { TenantsService } from '../tenants/tenants.service';

export interface ShippingOption {
  id: string;
  zoneId: string;
  name: unknown;
  estimate: unknown;
  priceCents: number;
  originalPriceCents: number;
  free: boolean;
}

@Injectable()
export class ShippingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantsService,
  ) {}

  /**
   * Options de livraison pour un pays, un poids et un montant donnés.
   * Gratuité : seuil du tarif, sinon seuil global (70 € par défaut), ou code promo « livraison offerte ».
   */
  async quote(tenantId: string, params: { country: string; weightGrams: number; subtotalCents: number; freeShipping?: boolean; thresholdCents?: number }): Promise<ShippingOption[]> {
    const settings = await this.tenants.getSettings(tenantId);
    const globalThreshold = settings.checkout.freeShippingThresholdCents;
    const zones = await this.prisma.shippingZone.findMany({
      where: { tenantId, isActive: true, countries: { has: params.country.toUpperCase() } },
      include: { rates: { where: { isActive: true }, orderBy: { position: 'asc' } } },
      orderBy: { position: 'asc' },
    });
    const options: ShippingOption[] = [];
    for (const zone of zones) {
      for (const rate of zone.rates) {
        if (rate.type === 'WEIGHT') {
          if (rate.minWeightGrams != null && params.weightGrams < rate.minWeightGrams) continue;
          if (rate.maxWeightGrams != null && params.weightGrams > rate.maxWeightGrams) continue;
        }
        if (rate.type === 'PRICE') {
          if (rate.minSubtotalCents != null && params.subtotalCents < rate.minSubtotalCents) continue;
          if (rate.maxSubtotalCents != null && params.subtotalCents > rate.maxSubtotalCents) continue;
        }
        // Seuil imposé (commandes revendeurs) : remplace ceux des tarifs ; 0 = jamais offerte
        const threshold = params.thresholdCents ?? rate.freeAboveCents ?? globalThreshold;
        const free = !!params.freeShipping || (threshold > 0 && params.subtotalCents >= threshold);
        options.push({
          id: rate.id,
          zoneId: zone.id,
          name: rate.name,
          estimate: rate.estimate,
          priceCents: free ? 0 : rate.priceCents,
          originalPriceCents: rate.priceCents,
          free,
        });
      }
      if (options.length) break; // première zone correspondante uniquement
    }
    return options;
  }

  /** Montant restant avant la livraison offerte (barre de progression du panier) */
  async freeShippingRemaining(tenantId: string, subtotalCents: number, thresholdCents?: number) {
    const settings = await this.tenants.getSettings(tenantId);
    const threshold = thresholdCents ?? settings.checkout.freeShippingThresholdCents;
    if (!threshold) return null;
    return { thresholdCents: threshold, remainingCents: Math.max(0, threshold - subtotalCents), reached: subtotalCents >= threshold };
  }

  async countries(tenantId: string) {
    const zones = await this.prisma.shippingZone.findMany({ where: { tenantId, isActive: true }, select: { countries: true } });
    return [...new Set(zones.flatMap((z) => z.countries))].sort();
  }

  buildTrackingUrl(carrier: Pick<Carrier, 'trackingUrlTemplate'> | null, trackingNumber: string, override?: string | null) {
    if (override) return override;
    if (!carrier?.trackingUrlTemplate) return null;
    return carrier.trackingUrlTemplate.replace(/\{number\}/g, encodeURIComponent(trackingNumber.trim()));
  }

  // ─── Admin : zones & tarifs ────────────────────────────────────────────────

  zones(tenantId: string) {
    return this.prisma.shippingZone.findMany({
      where: { tenantId },
      include: { rates: { orderBy: { position: 'asc' } } },
      orderBy: { position: 'asc' },
    });
  }

  createZone(tenantId: string, data: { name: object; countries: string[]; position?: number; isActive?: boolean }) {
    return this.prisma.shippingZone.create({ data: { tenantId, ...data, countries: data.countries.map((c) => c.toUpperCase()) } });
  }

  async updateZone(tenantId: string, id: string, data: Partial<{ name: object; countries: string[]; position: number; isActive: boolean }>) {
    await this.ownedZone(tenantId, id);
    return this.prisma.shippingZone.update({ where: { id }, data: { ...data, countries: data.countries?.map((c) => c.toUpperCase()) } });
  }

  async removeZone(tenantId: string, id: string) {
    await this.ownedZone(tenantId, id);
    await this.prisma.shippingZone.delete({ where: { id } });
    return { deleted: true };
  }

  async createRate(tenantId: string, zoneId: string, data: Omit<Prisma.ShippingRateUncheckedCreateInput, 'zoneId'>) {
    await this.ownedZone(tenantId, zoneId);
    return this.prisma.shippingRate.create({ data: { ...data, zoneId } });
  }

  async updateRate(tenantId: string, id: string, data: Prisma.ShippingRateUncheckedUpdateInput) {
    const rate = await this.prisma.shippingRate.findUnique({ where: { id }, include: { zone: true } });
    if (!rate || rate.zone.tenantId !== tenantId) throw new NotFoundException('Tarif introuvable');
    return this.prisma.shippingRate.update({ where: { id }, data: { ...data, zoneId: undefined } });
  }

  async removeRate(tenantId: string, id: string) {
    const rate = await this.prisma.shippingRate.findUnique({ where: { id }, include: { zone: true } });
    if (!rate || rate.zone.tenantId !== tenantId) throw new NotFoundException('Tarif introuvable');
    await this.prisma.shippingRate.delete({ where: { id } });
    return { deleted: true };
  }

  // ─── Admin : transporteurs ─────────────────────────────────────────────────

  carriers(tenantId: string, activeOnly = false) {
    return this.prisma.carrier.findMany({ where: { tenantId, ...(activeOnly ? { isActive: true } : {}) }, orderBy: { position: 'asc' } });
  }

  createCarrier(tenantId: string, data: { name: string; code: string; trackingUrlTemplate?: string | null; logoUrl?: string | null; isActive?: boolean; position?: number }) {
    return this.prisma.carrier.create({ data: { tenantId, ...data } });
  }

  async updateCarrier(tenantId: string, id: string, data: Partial<{ name: string; trackingUrlTemplate: string | null; logoUrl: string | null; isActive: boolean; position: number }>) {
    const carrier = await this.prisma.carrier.findFirst({ where: { id, tenantId } });
    if (!carrier) throw new NotFoundException('Transporteur introuvable');
    return this.prisma.carrier.update({ where: { id }, data });
  }

  async removeCarrier(tenantId: string, id: string) {
    const carrier = await this.prisma.carrier.findFirst({ where: { id, tenantId } });
    if (!carrier) throw new NotFoundException('Transporteur introuvable');
    await this.prisma.carrier.delete({ where: { id } });
    return { deleted: true };
  }

  private async ownedZone(tenantId: string, id: string) {
    const zone = await this.prisma.shippingZone.findFirst({ where: { id, tenantId } });
    if (!zone) throw new NotFoundException('Zone introuvable');
    return zone;
  }
}
