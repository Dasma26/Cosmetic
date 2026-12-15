/** Programme revendeurs : types partagés et calcul indicatif (le montant facturé est toujours celui du serveur). */
import type { Localized } from './types';

export interface ResellerTier {
  id: string;
  name: Localized;
  minQty: number;
  percent: number;
}

export interface ResellerAdvantage {
  icon: string;
  title: Localized;
  text: Localized;
}

export type ResellerShippingMode = 'SHOP' | 'CUSTOM' | 'PAID';
export type ResellerStatus = 'PENDING' | 'APPROVED' | 'SUSPENDED' | 'REJECTED';

export interface ResellerRules {
  enabled: boolean;
  firstOrderMinQty: number;
  reorderMinQty: number;
  tiers: ResellerTier[];
  allowPromoCodes: boolean;
  maxPerLine: number;
  shippingMode: ResellerShippingMode;
  freeShippingFromCents: number;
  minMarginPercent: number;
  previewDays: number;
  locatorEnabled: boolean;
  intro: Localized;
  advantages: ResellerAdvantage[];
}

export type ResellerProgram =
  | { enabled: false }
  | (Omit<ResellerRules, 'enabled' | 'maxPerLine' | 'minMarginPercent'> & { enabled: true; termsSlug: string; averagePriceCents: number });

/** Présent dans le panier d'un revendeur validé */
export interface CartResellerInfo {
  active: boolean;
  firstOrder: boolean;
  minQty: number;
  quantity: number;
  missingQty: number;
  percent: number;
  tierName: Localized | null;
  discountCents: number;
  nextTier: { name: Localized; percent: number; minQty: number; missingQty: number } | null;
  companyName: string;
  allowPromoCodes: boolean;
}

export interface ResellerProfile {
  id: string;
  status: ResellerStatus;
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  companyName: string;
  siret: string | null;
  vatNumber: string | null;
  line1: string | null;
  postalCode: string | null;
  city: string;
  country: string;
  salesChannel: string;
  volumeEstimate: string | null;
  message: string | null;
  adminNotes?: string | null;
  customDiscountPercent: number | null;
  termsAcceptedAt: string | null;
  approvedAt: string | null;
  decisionReason: string | null;
  showInLocator: boolean;
  publicName: string | null;
  publicAddress: string | null;
  publicPostalCode: string | null;
  publicCity: string | null;
  publicPhone: string | null;
  website: string | null;
  instagram: string | null;
  createdAt: string;
}

export const sortTiers = (tiers: ResellerTier[]) => [...tiers].sort((a, b) => a.minQty - b.minQty);

/** Même règle que le serveur : minimum de commande, puis palier atteint (ou remise négociée) */
export function estimate(rules: { tiers: ResellerTier[] }, quantity: number, minQty: number, customPercent?: number | null) {
  const tiers = sortTiers(rules.tiers);
  const active = quantity >= minQty;
  const reached = [...tiers].reverse().find((t) => quantity >= t.minQty) ?? null;
  const percent = active ? (customPercent ?? reached?.percent ?? 0) : 0;
  const next = !active
    ? { qty: minQty, percent: customPercent ?? [...tiers].reverse().find((t) => minQty >= t.minQty)?.percent ?? tiers[0]?.percent ?? 0 }
    : customPercent == null
      ? (tiers.filter((t) => t.minQty > quantity).map((t) => ({ qty: t.minQty, percent: t.percent }))[0] ?? null)
      : null;
  return { active, percent, tier: active && customPercent == null ? reached : null, next };
}

export const CHANNELS: Record<string, { fr: string; en: string }> = {
  SALON: { fr: 'Salon de coiffure', en: 'Hair salon' },
  SHOP: { fr: 'Boutique', en: 'Store' },
  ONLINE: { fr: 'En ligne', en: 'Online' },
  MARKET: { fr: 'Marché / événements', en: 'Markets / events' },
  HOME: { fr: 'À domicile', en: 'Home-based' },
  OTHER: { fr: 'Autre', en: 'Other' },
};

export const COUNTRIES: [string, string, string][] = [
  ['FR', 'France', 'France'],
  ['BE', 'Belgique', 'Belgium'],
  ['CH', 'Suisse', 'Switzerland'],
  ['LU', 'Luxembourg', 'Luxembourg'],
  ['CA', 'Canada', 'Canada'],
  ['SN', 'Sénégal', 'Senegal'],
  ['GN', 'Guinée', 'Guinea'],
  ['CI', 'Côte d’Ivoire', 'Ivory Coast'],
  ['ML', 'Mali', 'Mali'],
  ['US', 'États-Unis', 'United States'],
  ['GB', 'Royaume-Uni', 'United Kingdom'],
];

export const STATUS_LABELS: Record<ResellerStatus, { fr: string; en: string; tone: 'warning' | 'success' | 'danger' | 'neutral' }> = {
  PENDING: { fr: 'En attente', en: 'Pending', tone: 'warning' },
  APPROVED: { fr: 'Actif', en: 'Active', tone: 'success' },
  SUSPENDED: { fr: 'Suspendu', en: 'Suspended', tone: 'danger' },
  REJECTED: { fr: 'Refusé', en: 'Declined', tone: 'neutral' },
};

/** Réponse de GET /account/reseller (espace revendeur) */
export interface ResellerMe {
  profile: ResellerProfile | null;
  programEnabled?: boolean;
  needsTerms?: boolean;
  rules?: {
    minQty: number;
    firstOrder: boolean;
    firstOrderMinQty: number;
    reorderMinQty: number;
    tiers: ResellerTier[];
    allowPromoCodes: boolean;
    shippingMode: ResellerShippingMode;
    freeShippingFromCents: number;
    maxPerLine: number;
    locatorEnabled: boolean;
    termsSlug: string;
  };
  stats?: { paidOrders: number; totalCents: number; savedCents: number };
}
