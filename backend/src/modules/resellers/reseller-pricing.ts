import { Global, Injectable, Module } from '@nestjs/common';
import type { ResellerProfile } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { TenantsService } from '../tenants/tenants.service';
import { computeResellerQuote, ResellerQuote, ResellerSettings, resellerShippingThreshold } from './reseller.rules';

/** Quantité maximale d'un même article pour le grand public */
export const PUBLIC_MAX_PER_LINE = 20;

export type CartResellerQuote = ResellerQuote & {
  profileId: string;
  companyName: string;
  siret: string | null;
  allowPromoCodes: boolean;
  /** Seuil de livraison offerte propre aux revendeurs (undefined : règle de la boutique) */
  shippingThresholdCents?: number;
};

/** Point d'entrée unique du tarif revendeur, utilisé par le panier, la commande et l'espace revendeur. */
@Injectable()
export class ResellerPricingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantsService,
  ) {}

  /** Profil autorisé à acheter au tarif revendeur : validé, conditions acceptées, programme actif */
  async activeProfile(tenantId: string, userId: string | null | undefined): Promise<{ profile: ResellerProfile; settings: ResellerSettings } | null> {
    if (!userId) return null;
    const profile = await this.prisma.resellerProfile.findFirst({
      where: { tenantId, userId, status: 'APPROVED', termsAcceptedAt: { not: null }, user: { role: 'CUSTOMER', deletedAt: null } },
    });
    if (!profile) return null;
    const settings = (await this.tenants.getSettings(tenantId)).reseller;
    return settings.enabled ? { profile, settings } : null;
  }

  paidOrders(tenantId: string, profileId: string) {
    return this.prisma.order.count({ where: { tenantId, resellerId: profileId, status: { not: 'CANCELLED' }, paymentStatus: { in: ['PAID', 'PARTIALLY_REFUNDED'] } } });
  }

  async maxPerLine(tenantId: string, userId: string | null | undefined): Promise<number> {
    const active = await this.activeProfile(tenantId, userId);
    return active ? Math.max(active.settings.maxPerLine, PUBLIC_MAX_PER_LINE) : PUBLIC_MAX_PER_LINE;
  }

  /** null : la personne n'est pas revendeur (tarif public) */
  async quote(tenantId: string, userId: string | null | undefined, cart: { quantity: number; subtotalCents: number }): Promise<CartResellerQuote | null> {
    const active = await this.activeProfile(tenantId, userId);
    if (!active) return null;
    const { profile, settings } = active;
    const quote = computeResellerQuote(settings, { ...cart, paidOrders: await this.paidOrders(tenantId, profile.id), customPercent: profile.customDiscountPercent });
    return {
      ...quote,
      profileId: profile.id,
      companyName: profile.companyName,
      siret: profile.siret,
      allowPromoCodes: settings.allowPromoCodes,
      shippingThresholdCents: quote.active ? resellerShippingThreshold(settings) : undefined,
    };
  }
}

@Global()
@Module({
  providers: [ResellerPricingService],
  exports: [ResellerPricingService],
})
export class ResellerPricingModule {}
