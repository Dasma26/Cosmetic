import { describe, expect, it } from 'vitest';
import { computeResellerQuote, DEFAULT_RESELLER, resellerSettingsError, resellerShippingThreshold, type ResellerTier } from '../src/modules/resellers/reseller.rules';

const s = DEFAULT_RESELLER;
// Chaque article coûte 10 € au public et 6,50 € au revendeur : 3,50 € d'économie par article
const quote = (quantity: number, paidOrders: number) =>
  computeResellerQuote(s, { quantity, subtotalCents: quantity * 1000, paidOrders, resellerSavingsCents: quantity * 350 });

describe('prix vendeur', () => {
  it('première commande : aucun prix vendeur sous 30 articles', () => {
    const q = quote(29, 0);
    expect(q.active).toBe(false);
    expect(q.discountCents).toBe(0);
    expect(q.missingQty).toBe(1);
  });

  it('commandes suivantes : le minimum descend à 24', () => {
    expect(quote(24, 1)).toMatchObject({ active: true, discountCents: 24 * 350, missingQty: 0 });
    expect(quote(24, 0).active).toBe(false);
  });

  it('le prix vendeur ne dépend pas de la quantité : même économie par article à 30 et à 300', () => {
    expect(quote(30, 0).discountCents / 30).toBe(quote(300, 0).discountCents / 300);
    expect(quote(30, 0).percent).toBe(35);
    expect(quote(300, 0).percent).toBe(35);
  });

  it('sans prix vendeur renseigné, aucune remise', () => {
    const q = computeResellerQuote(s, { quantity: 40, subtotalCents: 40000, paidOrders: 0, resellerSavingsCents: 0 });
    expect(q).toMatchObject({ active: true, discountCents: 0, percent: 0 });
  });

  it('la remise ne dépasse jamais le sous-total', () => {
    expect(computeResellerQuote(s, { quantity: 30, subtotalCents: 1000, paidOrders: 0, resellerSavingsCents: 5000 }).discountCents).toBe(1000);
  });

  it('livraison : règle de la boutique, seuil propre ou payante', () => {
    expect(resellerShippingThreshold({ ...s, shippingMode: 'SHOP' })).toBeUndefined();
    expect(resellerShippingThreshold({ ...s, shippingMode: 'CUSTOM', freeShippingFromCents: 25000 })).toBe(25000);
    expect(resellerShippingThreshold({ ...s, shippingMode: 'PAID' })).toBe(0);
  });
});

// Paliers d'essai : c'est l'administratrice qui les définit, aucun n'existe d'office
const tiers: ResellerTier[] = [
  { id: 'a', name: { fr: 'Palier A', en: 'Tier A' }, minQty: 60, percent: 5 },
  { id: 'b', name: { fr: 'Palier B', en: 'Tier B' }, minQty: 120, percent: 8 },
  { id: 'c', name: { fr: 'Palier C', en: 'Tier C' }, minQty: 240, percent: 12 },
];
const withTiers = { ...s, tiers };
const tierQuote = (quantity: number, paidOrders = 0) =>
  computeResellerQuote(withTiers, { quantity, subtotalCents: quantity * 1000, paidOrders, resellerSavingsCents: quantity * 350 });

describe('paliers de remise', () => {
  it('aucun palier défini d’office', () => {
    expect(s.tiers).toEqual([]);
    expect(quote(300, 0)).toMatchObject({ tierPercent: 0, tierDiscountCents: 0, tierName: null, nextTier: null });
  });

  it('sous le premier palier : prix vendeur seul, et le premier palier est annoncé', () => {
    expect(tierQuote(30)).toMatchObject({ tierPercent: 0, tierDiscountCents: 0, tierName: null, nextTier: { percent: 5, minQty: 60, missingQty: 30 } });
  });

  it('applique le palier atteint sur le total déjà réduit par les prix vendeur', () => {
    // 60 articles : 60 000 − 21 000 = 39 000 → 5 % = 1 950
    const q = tierQuote(60);
    expect(q.tierPercent).toBe(5);
    expect(q.tierDiscountCents).toBe(1950);
    expect(q.discountCents).toBe(60 * 350 + 1950);
    expect(q.nextTier).toMatchObject({ percent: 8, minQty: 120, missingQty: 60 });
  });

  it('plus on commande, plus la remise totale augmente', () => {
    expect(tierQuote(120).tierPercent).toBe(8);
    expect(tierQuote(300).tierPercent).toBe(12);
    expect(tierQuote(300).nextTier).toBeNull();
    expect(tierQuote(300).percent).toBeGreaterThan(tierQuote(60).percent);
  });

  it('aucun palier tant que le minimum de commande n’est pas atteint', () => {
    expect(tierQuote(29, 0)).toMatchObject({ active: false, discountCents: 0, tierDiscountCents: 0, tierPercent: 0, nextTier: null });
  });

  it('la remise totale ne dépasse jamais le sous-total', () => {
    const q = computeResellerQuote(withTiers, { quantity: 300, subtotalCents: 1000, paidOrders: 0, resellerSavingsCents: 5000 });
    expect(q.discountCents).toBeLessThanOrEqual(1000);
  });
});

describe('contrôle des paliers', () => {
  it('accepte aucun palier ou des paliers cohérents', () => {
    expect(resellerSettingsError({ ...s, tiers: [] })).toBeNull();
    expect(resellerSettingsError(withTiers)).toBeNull();
  });

  it('refuse deux paliers à la même quantité ou une remise qui n’augmente pas', () => {
    expect(resellerSettingsError({ ...s, tiers: [tiers[0], { ...tiers[1], minQty: tiers[0].minQty }] })).toMatch(/même quantité/);
    expect(resellerSettingsError({ ...s, tiers: [tiers[0], { ...tiers[1], percent: tiers[0].percent }] })).toMatch(/augmenter/);
  });

  it('refuse un palier sans nom, une remise hors limites ou plus de 6 paliers', () => {
    expect(resellerSettingsError({ ...s, tiers: [{ ...tiers[0], name: { fr: ' ', en: '' } }] })).toMatch(/nom/);
    expect(resellerSettingsError({ ...s, tiers: [{ ...tiers[0], percent: 95 }] })).toMatch(/1 et 90/);
    expect(resellerSettingsError({ ...s, tiers: [{ ...tiers[0], minQty: 0 }] })).toMatch(/quantité/);
    const many = Array.from({ length: 7 }, (_, i) => ({ id: `t${i}`, name: { fr: `P${i}`, en: `P${i}` }, minQty: 10 * (i + 1), percent: i + 1 }));
    expect(resellerSettingsError({ ...s, tiers: many })).toMatch(/6 paliers/);
  });
});

describe('contrôle des réglages', () => {
  it('accepte les valeurs de départ', () => expect(resellerSettingsError(s)).toBeNull());

  it('accepte un minimum de 1 article (aucun minimum)', () => {
    expect(resellerSettingsError({ ...s, firstOrderMinQty: 1, reorderMinQty: 1 })).toBeNull();
  });

  it('refuse les valeurs hors limites', () => {
    expect(resellerSettingsError({ ...s, firstOrderMinQty: 0 })).not.toBeNull();
    expect(resellerSettingsError({ ...s, maxPerLine: 5000 })).not.toBeNull();
  });
});
