import { describe, expect, it } from 'vitest';
import { computeResellerQuote, DEFAULT_RESELLER, resellerSettingsError, resellerShippingThreshold } from '../src/modules/resellers/reseller.rules';

const s = DEFAULT_RESELLER;
const quote = (quantity: number, paidOrders: number, customPercent: number | null = null) =>
  computeResellerQuote(s, { quantity, subtotalCents: quantity * 1000, paidOrders, customPercent });

describe('tarif revendeur', () => {
  it('première commande : rien sous 30 articles', () => {
    const q = quote(29, 0);
    expect(q.active).toBe(false);
    expect(q.discountCents).toBe(0);
    expect(q.missingQty).toBe(1);
    expect(q.nextTier).toMatchObject({ percent: 25, missingQty: 1 });
  });

  it('commandes suivantes : le minimum descend à 24', () => {
    expect(quote(24, 1)).toMatchObject({ active: true, percent: 25, discountCents: 6000 });
    expect(quote(24, 0).active).toBe(false);
  });

  it('applique le palier atteint et annonce le suivant', () => {
    expect(quote(60, 0)).toMatchObject({ percent: 30, nextTier: { percent: 35, missingQty: 60 } });
    expect(quote(150, 2)).toMatchObject({ percent: 35, nextTier: null });
  });

  it('une remise négociée remplace le palier, sans supprimer le minimum', () => {
    expect(quote(30, 0, 40)).toMatchObject({ active: true, percent: 40, tierName: null, nextTier: null });
    expect(quote(10, 0, 40).active).toBe(false);
  });

  it('livraison : règle de la boutique, seuil propre ou payante', () => {
    expect(resellerShippingThreshold({ ...s, shippingMode: 'SHOP' })).toBeUndefined();
    expect(resellerShippingThreshold({ ...s, shippingMode: 'CUSTOM', freeShippingFromCents: 25000 })).toBe(25000);
    expect(resellerShippingThreshold({ ...s, shippingMode: 'PAID' })).toBe(0);
  });
});

describe('contrôle des réglages', () => {
  it('accepte les valeurs de départ', () => expect(resellerSettingsError(s)).toBeNull());

  it('refuse un premier palier au-dessus du minimum de commande', () => {
    expect(resellerSettingsError({ ...s, reorderMinQty: 12 })).toMatch(/premier palier/);
  });

  it('refuse deux paliers à la même quantité ou une remise qui n’augmente pas', () => {
    const [a, b, c] = s.tiers;
    expect(resellerSettingsError({ ...s, tiers: [a, { ...b, minQty: a.minQty }, c] })).toMatch(/même quantité/);
    expect(resellerSettingsError({ ...s, tiers: [a, { ...b, percent: a.percent }, c] })).toMatch(/augmenter/);
  });

  it('refuse les valeurs hors limites', () => {
    expect(resellerSettingsError({ ...s, firstOrderMinQty: 0 })).not.toBeNull();
    expect(resellerSettingsError({ ...s, maxPerLine: 5000 })).not.toBeNull();
    expect(resellerSettingsError({ ...s, tiers: [] })).not.toBeNull();
  });
});
