/**
 * Règles du programme revendeurs : valeurs par défaut, contrôle des réglages et calcul de la remise.
 * Fonctions pures (aucun accès base) : testées dans test/reseller-rules.spec.ts.
 * Toutes les valeurs sont modifiables dans Admin → Revendeurs → Règles.
 */

export interface ResellerTier {
  id: string;
  name: Record<string, string>;
  /** Nombre d'articles (tous produits confondus) à partir duquel le palier s'applique */
  minQty: number;
  percent: number;
}

export interface ResellerAdvantage {
  icon: string;
  title: Record<string, string>;
  text: Record<string, string>;
}

/** SHOP : même règle que la boutique · CUSTOM : offerte dès un montant propre · PAID : toujours payante */
export type ResellerShippingMode = 'SHOP' | 'CUSTOM' | 'PAID';

export interface ResellerSettings {
  enabled: boolean;
  firstOrderMinQty: number;
  reorderMinQty: number;
  tiers: ResellerTier[];
  allowPromoCodes: boolean;
  /** Quantité maximale d'un même article dans le panier d'un revendeur (20 pour le grand public) */
  maxPerLine: number;
  shippingMode: ResellerShippingMode;
  freeShippingFromCents: number;
  /** En dessous de cette marge, l'admin est alertée dans le simulateur */
  minMarginPercent: number;
  /** Nouveautés programmées visibles par les revendeurs N jours avant leur sortie */
  previewDays: number;
  locatorEnabled: boolean;
  intro: Record<string, string>;
  advantages: ResellerAdvantage[];
}

export const DEFAULT_RESELLER: ResellerSettings = {
  enabled: true,
  firstOrderMinQty: 30,
  reorderMinQty: 24,
  tiers: [
    { id: 'bronze', name: { fr: 'Bronze', en: 'Bronze' }, minQty: 24, percent: 25 },
    { id: 'argent', name: { fr: 'Argent', en: 'Silver' }, minQty: 60, percent: 30 },
    { id: 'or', name: { fr: 'Or', en: 'Gold' }, minQty: 120, percent: 35 },
  ],
  allowPromoCodes: false,
  maxPerLine: 200,
  shippingMode: 'SHOP',
  freeShippingFromCents: 30000,
  minMarginPercent: 30,
  previewDays: 30,
  locatorEnabled: true,
  intro: {
    fr: 'Proposez Les Soins Dasma dans votre salon, votre boutique ou en ligne, à des tarifs professionnels.',
    en: 'Offer Les Soins Dasma in your salon, shop or online, at trade prices.',
  },
  advantages: [
    { icon: 'percent', title: { fr: 'Tarifs dégressifs', en: 'Volume pricing' }, text: { fr: 'Plus vous commandez, plus la remise est forte. Factures professionnelles.', en: 'The more you order, the bigger the discount. Business invoices.' } },
    { icon: 'images', title: { fr: 'Kit de vente', en: 'Sales kit' }, text: { fr: 'Photos officielles et fiches produits à télécharger.', en: 'Official photos and product sheets to download.' } },
    { icon: 'sparkles', title: { fr: 'Nouveautés en avant-première', en: 'Early previews' }, text: { fr: 'Découvrez les prochaines sorties avant tout le monde.', en: 'See upcoming launches before everyone else.' } },
    { icon: 'map', title: { fr: 'Visibilité', en: 'Visibility' }, text: { fr: 'Votre point de vente sur la page « Où nous trouver ».', en: 'Your store on the “Where to find us” page.' } },
    { icon: 'repeat', title: { fr: 'Recommande en un clic', en: 'One-click reorder' }, text: { fr: 'Repassez une commande précédente sans tout ressaisir.', en: 'Repeat a previous order without starting over.' } },
  ],
};

const isInt = (v: unknown, min: number, max: number) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown) => (isObj(v) && typeof v.fr === 'string' ? v.fr.trim() : '');

export const sortedTiers = (tiers: ResellerTier[]) => [...tiers].sort((a, b) => a.minQty - b.minQty);

/** Message d'erreur lisible, ou null si les réglages (complets) sont cohérents */
export function resellerSettingsError(s: ResellerSettings): string | null {
  if (typeof s.enabled !== 'boolean' || typeof s.allowPromoCodes !== 'boolean' || typeof s.locatorEnabled !== 'boolean') return 'Valeur invalide';
  if (!isInt(s.firstOrderMinQty, 1, 10000)) return 'La quantité minimale de la première commande doit être un entier entre 1 et 10 000';
  if (!isInt(s.reorderMinQty, 1, 10000)) return 'La quantité minimale des commandes suivantes doit être un entier entre 1 et 10 000';
  if (!Array.isArray(s.tiers) || s.tiers.length < 1 || s.tiers.length > 6) return 'Définissez entre 1 et 6 paliers';
  for (const tier of s.tiers) {
    if (!isObj(tier) || !tier.id || !text(tier.name)) return 'Chaque palier doit avoir un nom';
    if (!isInt(tier.minQty, 1, 10000)) return `Palier « ${text(tier.name)} » : quantité invalide`;
    if (!isInt(tier.percent, 1, 90)) return `Palier « ${text(tier.name)} » : la remise doit être comprise entre 1 et 90 %`;
  }
  const tiers = sortedTiers(s.tiers);
  for (let i = 1; i < tiers.length; i++) {
    if (tiers[i].minQty === tiers[i - 1].minQty) return 'Deux paliers ne peuvent pas commencer à la même quantité';
    if (tiers[i].percent <= tiers[i - 1].percent) return 'La remise doit augmenter d’un palier au suivant';
  }
  const lowest = tiers[0].minQty;
  if (lowest > s.reorderMinQty || lowest > s.firstOrderMinQty) return `Le premier palier (${lowest} articles) ne doit pas dépasser les quantités minimales de commande`;
  if (!isInt(s.maxPerLine, 1, 999)) return 'La quantité maximale par article doit être comprise entre 1 et 999';
  if (!['SHOP', 'CUSTOM', 'PAID'].includes(s.shippingMode)) return 'Règle de livraison invalide';
  if (!isInt(s.freeShippingFromCents, 0, 100_000_000)) return 'Montant de livraison offerte invalide';
  if (s.shippingMode === 'CUSTOM' && s.freeShippingFromCents < 1) return 'Indiquez à partir de quel montant la livraison est offerte';
  if (!isInt(s.minMarginPercent, 0, 99)) return 'La marge minimale doit être comprise entre 0 et 99 %';
  if (!isInt(s.previewDays, 0, 365)) return 'La durée d’avant-première doit être comprise entre 0 et 365 jours';
  if (!Array.isArray(s.advantages) || s.advantages.length > 8 || s.advantages.some((a) => !isObj(a) || !text(a.title))) return 'Chaque avantage doit avoir un titre (8 maximum)';
  return null;
}

export interface ResellerQuote {
  /** true : le tarif revendeur s'applique à ce panier */
  active: boolean;
  firstOrder: boolean;
  minQty: number;
  quantity: number;
  /** Articles manquants pour débloquer le tarif revendeur */
  missingQty: number;
  percent: number;
  tierName: Record<string, string> | null;
  discountCents: number;
  /** Prochain palier à atteindre (ou premier palier si le minimum n'est pas atteint) */
  nextTier: { name: Record<string, string>; percent: number; minQty: number; missingQty: number } | null;
}

export function computeResellerQuote(
  s: ResellerSettings,
  input: { quantity: number; subtotalCents: number; paidOrders: number; customPercent?: number | null },
): ResellerQuote {
  const tiers = sortedTiers(s.tiers);
  const firstOrder = input.paidOrders === 0;
  const minQty = firstOrder ? s.firstOrderMinQty : s.reorderMinQty;
  const active = input.quantity >= minQty;
  const reached = [...tiers].reverse().find((t) => input.quantity >= t.minQty) ?? null;
  const custom = input.customPercent ?? null;
  const percent = active ? (custom ?? reached?.percent ?? 0) : 0;

  let nextTier: ResellerQuote['nextTier'] = null;
  if (!active) {
    const unlocked = [...tiers].reverse().find((t) => minQty >= t.minQty) ?? tiers[0];
    nextTier = { name: unlocked.name, percent: custom ?? unlocked.percent, minQty, missingQty: minQty - input.quantity };
  } else if (custom == null) {
    const next = tiers.find((t) => t.minQty > input.quantity);
    if (next) nextTier = { name: next.name, percent: next.percent, minQty: next.minQty, missingQty: next.minQty - input.quantity };
  }

  return {
    active,
    firstOrder,
    minQty,
    quantity: input.quantity,
    missingQty: active ? 0 : minQty - input.quantity,
    percent,
    tierName: active && custom == null ? (reached?.name ?? null) : null,
    discountCents: Math.round((input.subtotalCents * percent) / 100),
    nextTier,
  };
}

/** Seuil de livraison offerte à appliquer à une commande revendeur (undefined : règle de la boutique) */
export function resellerShippingThreshold(s: ResellerSettings): number | undefined {
  if (s.shippingMode === 'CUSTOM') return s.freeShippingFromCents;
  if (s.shippingMode === 'PAID') return 0;
  return undefined;
}
