/**
 * Règles du programme revendeurs : valeurs par défaut, contrôle des réglages et calcul de la remise.
 * Le prix vendeur est unique par déclinaison (champ « Prix vendeur » de la fiche produit) : il ne dépend pas de la quantité.
 * Fonctions pures (aucun accès base) : testées dans test/reseller-rules.spec.ts.
 * Toutes les valeurs sont modifiables dans Admin → Revendeurs → Règles.
 */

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
    { icon: 'percent', title: { fr: 'Prix vendeur', en: 'Trade prices' }, text: { fr: 'Un prix vendeur fixe sur chaque produit, quelle que soit la quantité. Factures professionnelles.', en: 'A fixed trade price on every product, whatever the quantity. Business invoices.' } },
    { icon: 'images', title: { fr: 'Kit de vente', en: 'Sales kit' }, text: { fr: 'Photos officielles et fiches produits à télécharger.', en: 'Official photos and product sheets to download.' } },
    { icon: 'sparkles', title: { fr: 'Nouveautés en avant-première', en: 'Early previews' }, text: { fr: 'Découvrez les prochaines sorties avant tout le monde.', en: 'See upcoming launches before everyone else.' } },
    { icon: 'map', title: { fr: 'Visibilité', en: 'Visibility' }, text: { fr: 'Votre point de vente sur la page « Où nous trouver ».', en: 'Your store on the “Where to find us” page.' } },
    { icon: 'repeat', title: { fr: 'Recommande en un clic', en: 'One-click reorder' }, text: { fr: 'Repassez une commande précédente sans tout ressaisir.', en: 'Repeat a previous order without starting over.' } },
  ],
};

const isInt = (v: unknown, min: number, max: number) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown) => (isObj(v) && typeof v.fr === 'string' ? v.fr.trim() : '');

/** Message d'erreur lisible, ou null si les réglages (complets) sont cohérents */
export function resellerSettingsError(s: ResellerSettings): string | null {
  if (typeof s.enabled !== 'boolean' || typeof s.allowPromoCodes !== 'boolean' || typeof s.locatorEnabled !== 'boolean') return 'Valeur invalide';
  if (!isInt(s.firstOrderMinQty, 1, 10000)) return 'La quantité minimale de la première commande doit être un entier entre 1 et 10 000';
  if (!isInt(s.reorderMinQty, 1, 10000)) return 'La quantité minimale des commandes suivantes doit être un entier entre 1 et 10 000';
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
  /** Remise totale = prix client − prix vendeur, sur les lignes qui ont un prix vendeur */
  discountCents: number;
  /** Remise moyenne du panier en % (indicatif, pour les anciens écrans et la facture) */
  percent: number;
}

/**
 * `resellerSavingsCents` : économie totale du panier si les prix vendeur s'appliquent
 * (somme, par ligne, de quantité × (prix client − prix vendeur)).
 */
export function computeResellerQuote(
  s: ResellerSettings,
  input: { quantity: number; subtotalCents: number; paidOrders: number; resellerSavingsCents: number },
): ResellerQuote {
  const firstOrder = input.paidOrders === 0;
  const minQty = firstOrder ? s.firstOrderMinQty : s.reorderMinQty;
  const active = input.quantity >= minQty;
  const discountCents = active ? Math.max(0, Math.min(input.resellerSavingsCents, input.subtotalCents)) : 0;
  return {
    active,
    firstOrder,
    minQty,
    quantity: input.quantity,
    missingQty: active ? 0 : minQty - input.quantity,
    discountCents,
    percent: input.subtotalCents > 0 ? Math.round((discountCents / input.subtotalCents) * 100) : 0,
  };
}

/** Seuil de livraison offerte à appliquer à une commande revendeur (undefined : règle de la boutique) */
export function resellerShippingThreshold(s: ResellerSettings): number | undefined {
  if (s.shippingMode === 'CUSTOM') return s.freeShippingFromCents;
  if (s.shippingMode === 'PAID') return 0;
  return undefined;
}
