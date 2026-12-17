import { describe, expect, it } from 'vitest';
import { computeResellerQuote, DEFAULT_RESELLER, resellerSettingsError, resellerShippingThreshold } from '../src/modules/resellers/reseller.rules';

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
