import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { authHeader, carrierSlug, isDeliveredStatus, parcelWeightGrams, parseAnnounce, parseOptions, remainingItems, sendcloudErrorMessage, sendcloudWeight, toSendcloudAddress, verifySignature } from '../src/modules/sendcloud/sendcloud.logic';

describe('articles restant à expédier et poids', () => {
  const items = [
    { id: 'a', quantity: 2, weightGrams: 250 },
    { id: 'b', quantity: 1, weightGrams: 400 },
  ];
  it('sans colis : tout reste à expédier', () => {
    const left = remainingItems(items, []);
    expect(left.map((i) => [i.id, i.left])).toEqual([['a', 2], ['b', 1]]);
    expect(parcelWeightGrams(left)).toBe(900);
  });
  it('colis partiel : seul le reste est pesé', () => {
    const left = remainingItems(items, [{ items: [{ orderItemId: 'a', quantity: 1 }] }]);
    expect(left.map((i) => [i.id, i.left])).toEqual([['a', 1], ['b', 1]]);
    expect(parcelWeightGrams(left)).toBe(650);
  });
  it('un colis sans détail = toute la commande expédiée', () => {
    expect(remainingItems(items, [{ items: [] }])).toEqual([]);
  });
  it('poids minimum 100 g et format kg', () => {
    expect(parcelWeightGrams([{ left: 1, weightGrams: 0 }])).toBe(100);
    expect(sendcloudWeight(450)).toEqual({ value: '0.450', unit: 'kg' });
    expect(sendcloudWeight(5)).toEqual({ value: '0.100', unit: 'kg' });
  });
});

describe('adresse', () => {
  it('convertit l’adresse de la commande', () => {
    expect(toSendcloudAddress({ firstName: 'Aminata', lastName: 'Diallo', line1: '12 rue des Lilas', line2: 'Bât. B', postalCode: '78000', city: 'Versailles', country: 'fr', phone: '+33 6 12 34 56 78' }, 'a@b.fr')).toEqual({
      name: 'Aminata Diallo',
      address_line_1: '12 rue des Lilas',
      address_line_2: 'Bât. B',
      postal_code: '78000',
      city: 'Versailles',
      country_code: 'FR',
      phone_number: '+33612345678',
      email: 'a@b.fr',
    });
  });
});

describe('choix de transporteur', () => {
  const body = {
    data: [
      { code: 'colissimo:home', name: 'Colissimo Domicile', carrier: { code: 'colissimo', name: 'Colissimo' }, contract: { id: 5 }, functionalities: { last_mile: 'home_delivery' }, requirements: { is_service_point_required: false }, quotes: [{ lead_time: 48, price: { total: { value: '6.90', currency: 'EUR' } } }] },
      { code: 'mondial_relay:point', name: 'Mondial Relay Point Relais', carrier: { code: 'mondial_relay', name: 'Mondial Relay' }, contract: { id: 7 }, functionalities: { last_mile: 'service_point' }, requirements: { is_service_point_required: true }, quotes: [{ price: { total: { value: '4.10', currency: 'EUR' } } }] },
      { code: 'chronopost:13h', name: 'Chrono 13', carrier: { code: 'chronopost', name: 'Chronopost' }, contract: { id: 6 }, functionalities: { last_mile: 'home_delivery' }, requirements: { is_service_point_required: false }, quotes: [{ lead_time: 24, price: { total: { value: '5.35', currency: 'EUR' } } }] },
      { code: 'x:err', name: 'Erreur', carrier: { code: 'x' }, contract: { id: 9 }, quote_error: { message: 'no price' }, quotes: [] },
      { name: 'sans code' },
    ],
  };
  it('retire les points relais et les erreurs, trie par prix', () => {
    const o = parseOptions(body);
    expect(o.map((x) => x.code)).toEqual(['chronopost:13h', 'colissimo:home']);
    expect(o[0]).toMatchObject({ priceCents: 535, leadTimeHours: 24, contractId: 6, carrierName: 'Chronopost' });
  });
  it('réponse vide ou invalide', () => {
    expect(parseOptions(null)).toEqual([]);
    expect(parseOptions({ data: null })).toEqual([]);
  });
  it('code transporteur compatible avec la plateforme', () => {
    expect(carrierSlug('mondial_relay')).toBe('mondial-relay');
    expect(carrierSlug('')).toBe('sendcloud');
  });
});

describe('réponses Sendcloud', () => {
  it('lit le colis annoncé', () => {
    const r = parseAnnounce({ data: { id: 'S1', carrier: { code: 'colissimo', name: 'Colissimo' }, parcels: [{ id: 383707309, tracking_number: '6A123', tracking_url: 'https://tracking.sendcloud.sc/x' }], errors: [] } });
    expect(r).toMatchObject({ shipmentId: 'S1', parcelId: 383707309, trackingNumber: '6A123', trackingUrl: 'https://tracking.sendcloud.sc/x', carrierName: 'Colissimo' });
  });
  it('numéro de suivi absent = null', () => {
    expect(parseAnnounce({ data: { parcels: [{ id: 1 }], errors: [{ detail: 'Adresse invalide' }] } })).toMatchObject({ trackingNumber: null, errors: ['Adresse invalide'] });
  });
  it('messages d’erreur lisibles', () => {
    expect(sendcloudErrorMessage(401, null)).toContain('clés');
    expect(sendcloudErrorMessage(400, { errors: [{ detail: 'Postal code invalid', source: { pointer: '/to_address/postal_code' } }] })).toBe('Sendcloud : Postal code invalid (to_address/postal_code)');
  });
  it('authentification Basic', () => {
    expect(authHeader('pub', 'sec')).toBe(`Basic ${Buffer.from('pub:sec').toString('base64')}`);
  });
});

describe('webhook', () => {
  const secret = 'cle-secrete-de-test';
  const body = Buffer.from(JSON.stringify({ action: 'parcel_status_changed', parcel: { tracking_number: '6A123', status: { id: 11, message: 'Delivered' } } }));
  const sig = createHmac('sha256', secret).update(body).digest('hex');
  it('accepte une signature valide', () => expect(verifySignature(body, sig, secret)).toBe(true));
  it('refuse une signature fausse, absente, ou un corps modifié', () => {
    expect(verifySignature(body, 'a'.repeat(64), secret)).toBe(false);
    expect(verifySignature(body, undefined, secret)).toBe(false);
    expect(verifySignature(Buffer.from('{"x":1}'), sig, secret)).toBe(false);
    expect(verifySignature(body, sig, '')).toBe(false);
  });
  it('reconnaît « livré » (formats v2 et v3) et rien d’autre', () => {
    expect(isDeliveredStatus({ id: 11, message: 'Delivered' })).toBe(true);
    expect(isDeliveredStatus({ code: 'DELIVERED', message: 'Delivered' })).toBe(true);
    expect(isDeliveredStatus({ id: 12, message: 'Not delivered' })).toBe(false);
    expect(isDeliveredStatus({ code: 'ANNOUNCED', message: 'Announced' })).toBe(false);
    expect(isDeliveredStatus(undefined)).toBe(false);
  });
});
