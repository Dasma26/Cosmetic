/** Programme revendeurs : types partagés et calcul indicatif (le montant facturé est toujours celui du serveur). */
import type { Localized } from './types';

export interface ResellerAdvantage {
  icon: string;
  title: Localized;
  text: Localized;
}

/** Palier de remise supplémentaire selon la quantité : nom, seuil et taux sont saisis par l'administratrice */
export interface ResellerTier {
  id: string;
  name: Localized;
  /** Nombre d'articles (tous produits confondus) à partir duquel le palier s'applique */
  minQty: number;
  /** Remise supplémentaire, en % du total au prix vendeur */
  percent: number;
}

export const sortTiers = (tiers: ResellerTier[] | undefined | null) => [...(tiers ?? [])].sort((a, b) => a.minQty - b.minQty);

/** Palier atteint pour une quantité (null : aucun) et prochain palier à viser */
export function tierFor(tiers: ResellerTier[] | undefined | null, qty: number) {
  const sorted = sortTiers(tiers);
  return { reached: [...sorted].reverse().find((tier) => qty >= tier.minQty) ?? null, next: sorted.find((tier) => tier.minQty > qty) ?? null };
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
  | (Omit<ResellerRules, 'enabled' | 'maxPerLine' | 'minMarginPercent'> & { enabled: true; termsSlug: string; averagePriceCents: number; savingPercent: number | null });

/** Présent dans le panier d'un revendeur validé */
export interface CartResellerInfo {
  active: boolean;
  firstOrder: boolean;
  minQty: number;
  quantity: number;
  missingQty: number;
  /** Remise moyenne du panier en % (indicatif) */
  percent: number;
  /** Remise totale = prix vendeur + palier */
  discountCents: number;
  /** Dont remise de palier (0 : aucun palier atteint) */
  tierDiscountCents: number;
  tierPercent: number;
  tierName: Localized | null;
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

/** Prix vendeur de chaque déclinaison (variantId → centimes), réservé au revendeur validé */
export type ResellerPrices = Record<string, number>;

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
