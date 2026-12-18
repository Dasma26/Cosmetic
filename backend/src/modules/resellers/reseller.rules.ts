/**
 * Règles du programme revendeurs : valeurs par défaut, contrôle des réglages et calcul de la remise.
 * Le prix vendeur est unique par déclinaison (champ « Prix vendeur » de la fiche produit) : il ne dépend pas de la quantité.
 * Les paliers ajoutent une remise supplémentaire (en %) sur le total au prix vendeur, selon le nombre d'articles de la commande.
 * Aucun palier n'est défini d'office : noms, quantités et taux sont saisis par l'administratrice.
 * Fonctions pures (aucun accès base) : testées dans test/reseller-rules.spec.ts.
 * Toutes les valeurs sont modifiables dans Admin → Revendeurs → Règles.
 */

export interface ResellerTier {
  id: string;
  name: Record<string, string>;
  /** Nombre d'articles (tous produits confondus) à partir duquel le palier s'applique */
  minQty: number;
  /** Remise supplémentaire, en % du total au prix vendeur */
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
  /** Paliers de remise supplémentaire selon la quantité commandée (vide : aucun palier) */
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
  tiers: [],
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
    { icon: 'percent', title: { fr: 'Prix vendeur', en: 'Trade prices' }, text: { fr: 'Un prix vendeur sur chaque produit, et des remises supplémentaires quand vous commandez plus. Factures professionnelles.', en: 'A trade price on every product, plus extra discounts when you order more. Business invoices.' } },
    { icon: 'images', title: { fr: 'Kit de vente', en: 'Sales kit' }, text: { fr: 'Photos officielles et fiches produits à télécharger.', en: 'Official photos and product sheets to download.' } },
    { icon: 'sparkles', title: { fr: 'Nouveautés en avant-première', en: 'Early previews' }, text: { fr: 'Découvrez les prochaines sorties avant tout le monde.', en: 'See upcoming launches before everyone else.' } },
    { icon: 'map', title: { fr: 'Visibilité', en: 'Visibility' }, text: { fr: 'Votre point de vente sur la page « Où nous trouver ».', en: 'Your store on the “Where to find us” page.' } },
    { icon: 'repeat', title: { fr: 'Recommande en un clic', en: 'One-click reorder' }, text: { fr: 'Repassez une commande précédente sans tout ressaisir.', en: 'Repeat a previous order without starting over.' } },
  ],
};

const isInt = (v: unknown, min: number, max: number) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown) => (isObj(v) && typeof v.fr === 'string' ? v.fr.trim() : '');

export const sortedTiers = (tiers: ResellerTier[] | undefined | null) => [...(tiers ?? [])].sort((a, b) => a.minQty - b.minQty);

/** Contrôle des paliers : 0 à 6, chacun nommé, quantités distinctes et remise qui augmente d'un palier au suivant */
export function resellerTiersError(tiers: unknown): string | null {
  if (!Array.isArray(tiers) || tiers.length > 6) return 'Définissez 6 paliers au maximum';
  for (const tier of tiers) {
    if (!isObj(tier) || typeof tier.id !== 'string' || !tier.id || !text(tier.name)) return 'Chaque palier doit avoir un nom';
    if (!isInt(tier.minQty, 1, 10000)) return `Palier « ${text(tier.name)} » : la quantité doit être un entier entre 1 et 10 000`;
    if (!isInt(tier.percent, 1, 90)) return `Palier « ${text(tier.name)} » : la remise doit être comprise entre 1 et 90 %`;
  }
  const sorted = sortedTiers(tiers as ResellerTier[]);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].minQty === sorted[i - 1].minQty) return 'Deux paliers ne peuvent pas commencer à la même quantité';
    if (sorted[i].percent <= sorted[i - 1].percent) return 'La remise doit augmenter d’un palier au suivant';
  }
  return null;
}

/** Message d'erreur lisible, ou null si les réglages (complets) sont cohérents */
export function resellerSettingsError(s: ResellerSettings): string | null {
  if (typeof s.enabled !== 'boolean' || typeof s.allowPromoCodes !== 'boolean' || typeof s.locatorEnabled !== 'boolean') return 'Valeur invalide';
  if (!isInt(s.firstOrderMinQty, 1, 10000)) return 'La quantité minimale de la première commande doit être un entier entre 1 et 10 000';
  if (!isInt(s.reorderMinQty, 1, 10000)) return 'La quantité minimale des commandes suivantes doit être un entier entre 1 et 10 000';
  const tierError = resellerTiersError(s.tiers);
  if (tierError) return tierError;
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
  /** true : les prix vendeur s'appliquent à ce panier (minimum de commande atteint) */
  active: boolean;
  firstOrder: boolean;
  minQty: number;
  quantity: number;
  /** Articles manquants pour débloquer les prix vendeur */
  missingQty: number;
  /** Remise totale = (prix client − prix vendeur) + remise de palier */
  discountCents: number;
  /** Dont remise de palier, calculée sur le total au prix vendeur (0 sans palier atteint) */
  tierDiscountCents: number;
  /** Taux du palier atteint (0 : aucun) et son nom */
  tierPercent: number;
  tierName: Record<string, string> | null;
  /** Prochain palier à atteindre (null : meilleur palier atteint, aucun palier, ou minimum de commande non atteint) */
  nextTier: { name: Record<string, string>; percent: number; minQty: number; missingQty: number } | null;
  /** Remise moyenne du panier en % (indicatif, pour les anciens écrans et la facture) */
  percent: number;
}

/**
 * `resellerSavingsCents` : économie totale du panier si les prix vendeur s'appliquent
 * (somme, par ligne, de quantité × (prix client − prix vendeur)). Le palier atteint s'y ajoute.
 */
export function computeResellerQuote(
  s: ResellerSettings,
  input: { quantity: number; subtotalCents: number; paidOrders: number; resellerSavingsCents: number },
): ResellerQuote {
  const firstOrder = input.paidOrders === 0;
  const minQty = firstOrder ? s.firstOrderMinQty : s.reorderMinQty;
  const active = input.quantity >= minQty;
  const savingsCents = active ? Math.max(0, Math.min(input.resellerSavingsCents, input.subtotalCents)) : 0;
  const tiers = sortedTiers(s.tiers);
  const reached = active ? ([...tiers].reverse().find((t) => input.quantity >= t.minQty) ?? null) : null;
  const next = active ? tiers.find((t) => t.minQty > input.quantity) : undefined;
  // Le palier s'applique au total déjà réduit par les prix vendeur
  const tierDiscountCents = reached ? Math.round(((input.subtotalCents - savingsCents) * reached.percent) / 100) : 0;
  const discountCents = savingsCents + tierDiscountCents;
  return {
    active,
    firstOrder,
    minQty,
    quantity: input.quantity,
    missingQty: active ? 0 : minQty - input.quantity,
    discountCents,
    tierDiscountCents,
    tierPercent: reached?.percent ?? 0,
    tierName: reached?.name ?? null,
    nextTier: next ? { name: next.name, percent: next.percent, minQty: next.minQty, missingQty: next.minQty - input.quantity } : null,
    percent: input.subtotalCents > 0 ? Math.round((discountCents / input.subtotalCents) * 100) : 0,
  };
}

/** Seuil de livraison offerte à appliquer à une commande revendeur (undefined : règle de la boutique) */
export function resellerShippingThreshold(s: ResellerSettings): number | undefined {
  if (s.shippingMode === 'CUSTOM') return s.freeShippingFromCents;
  if (s.shippingMode === 'PAID') return 0;
  return undefined;
}
