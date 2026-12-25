import { createHmac, timingSafeEqual } from 'node:crypto';

/** Logique pure de l'intégration Sendcloud (sans accès réseau ni base : testable seule). */

export interface SendcloudOption {
  code: string;
  name: string;
  carrierCode: string;
  carrierName: string;
  contractId: number;
  /** Prix HT facturé par Sendcloud, en centimes (null si non calculé) */
  priceCents: number | null;
  currency: string;
  /** Délai indicatif en heures */
  leadTimeHours: number | null;
  /** Livraison en point relais */
  servicePoint: boolean;
}

type Json = Record<string, any>;

export const authHeader = (publicKey: string, secretKey: string) => `Basic ${Buffer.from(`${publicKey}:${secretKey}`).toString('base64')}`;

/** Poids en grammes des articles encore à expédier (minimum 100 g : les transporteurs refusent un poids nul) */
export function remainingItems(items: { id: string; quantity: number; weightGrams: number }[], shipments: { items: unknown }[]) {
  const shipped = new Map<string, number>();
  for (const s of shipments) {
    const lines = (Array.isArray(s.items) ? s.items : []) as { orderItemId: string; quantity: number }[];
    // Un colis sans détail = toute la commande
    if (!lines.length) items.forEach((i) => shipped.set(i.id, i.quantity));
    for (const l of lines) shipped.set(l.orderItemId, (shipped.get(l.orderItemId) ?? 0) + l.quantity);
  }
  return items.map((i) => ({ ...i, left: Math.max(0, i.quantity - (shipped.get(i.id) ?? 0)) })).filter((i) => i.left > 0);
}

export function parcelWeightGrams(left: { left: number; weightGrams: number }[]): number {
  const total = left.reduce((sum, i) => sum + i.left * Math.max(0, i.weightGrams), 0);
  return Math.max(100, Math.round(total));
}

/** Poids au format Sendcloud : { value: "0.450", unit: "kg" } */
export const sendcloudWeight = (grams: number) => ({ value: (Math.max(100, Math.round(grams)) / 1000).toFixed(3), unit: 'kg' });

/** Adresse de livraison de la commande → adresse Sendcloud */
export function toSendcloudAddress(a: Json, email?: string | null) {
  const phone = typeof a.phone === 'string' ? a.phone.replace(/[\s().-]/g, '') : '';
  return {
    name: `${a.firstName ?? ''} ${a.lastName ?? ''}`.trim() || 'Client',
    ...(a.company ? { company_name: String(a.company) } : {}),
    address_line_1: String(a.line1 ?? ''),
    ...(a.line2 ? { address_line_2: String(a.line2) } : {}),
    postal_code: String(a.postalCode ?? ''),
    city: String(a.city ?? ''),
    country_code: String(a.country ?? 'FR').toUpperCase(),
    ...(phone ? { phone_number: phone } : {}),
    ...(email ? { email } : {}),
  };
}

/** Réponse de « shipping-options » → choix simples pour l'admin (sans point relais pour l'instant, triés par prix) */
export function parseOptions(body: unknown): SendcloudOption[] {
  const data = (body as Json | null)?.data;
  if (!Array.isArray(data)) return [];
  const out: SendcloudOption[] = [];
  for (const o of data as Json[]) {
    if (!o?.code || o?.contract?.id == null) continue;
    const servicePoint = !!o.requirements?.is_service_point_required || o.functionalities?.last_mile === 'service_point';
    if (servicePoint || o.quote_error) continue;
    const quote = Array.isArray(o.quotes) ? o.quotes[0] : null;
    const value = quote?.price?.total?.value;
    const price = value != null && Number.isFinite(Number(value)) ? Math.round(Number(value) * 100) : null;
    out.push({
      code: String(o.code),
      name: String(o.name ?? o.product?.name ?? o.code),
      carrierCode: String(o.carrier?.code ?? ''),
      carrierName: String(o.carrier?.name ?? o.carrier?.code ?? ''),
      contractId: Number(o.contract.id),
      priceCents: price,
      currency: String(quote?.price?.total?.currency ?? 'EUR'),
      leadTimeHours: typeof quote?.lead_time === 'number' ? quote.lead_time : null,
      servicePoint: false,
    });
  }
  return out.sort((a, b) => (a.priceCents ?? Number.MAX_SAFE_INTEGER) - (b.priceCents ?? Number.MAX_SAFE_INTEGER));
}

/** Code transporteur Sendcloud (« mondial_relay ») → code accepté par la plateforme (« mondial-relay ») */
export const carrierSlug = (code: string) => code.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'sendcloud';

/** Premier colis de la réponse d'annonce (v3) */
export function parseAnnounce(body: unknown) {
  const d = (body as Json | null)?.data;
  const parcel = Array.isArray(d?.parcels) ? d.parcels[0] : null;
  const tracking = parcel?.tracking_number ?? parcel?.tracking_numbers?.[0]?.tracking_number ?? null;
  return {
    shipmentId: d?.id ? String(d.id) : null,
    parcelId: typeof parcel?.id === 'number' ? (parcel.id as number) : null,
    trackingNumber: tracking ? String(tracking) : null,
    trackingUrl: parcel?.tracking_url ? String(parcel.tracking_url) : null,
    carrierCode: String(d?.carrier?.code ?? ''),
    carrierName: String(d?.carrier?.name ?? d?.carrier?.code ?? 'Transporteur'),
    errors: (Array.isArray(d?.errors) ? d.errors : []).map((e: Json) => String(e?.detail ?? e?.message ?? e)).filter(Boolean),
  };
}

/** Message lisible à partir d'une erreur Sendcloud (400/401/403…) */
export function sendcloudErrorMessage(status: number, body: unknown): string {
  if (status === 401 || status === 403) return 'Sendcloud a refusé les clés d’accès : vérifiez-les dans Render (SENDCLOUD_PUBLIC_KEY / SENDCLOUD_SECRET_KEY).';
  const errors = (body as Json | null)?.errors;
  if (Array.isArray(errors) && errors.length) {
    const first = errors[0] as Json;
    const where = first?.source?.pointer ? ` (${String(first.source.pointer).replace(/^\//, '')})` : '';
    return `Sendcloud : ${String(first?.detail ?? first?.message ?? 'demande refusée')}${where}`;
  }
  const msg = (body as Json | null)?.message ?? (body as Json | null)?.error?.message;
  return msg ? `Sendcloud : ${String(msg)}` : `Sendcloud a répondu avec une erreur (${status}).`;
}

/** Colis livré ? (tolère les formats de statut v2 « {id, message} » et v3 « {code, message} ») */
export function isDeliveredStatus(status: unknown): boolean {
  const s = (status ?? {}) as Json;
  const message = String(s.message ?? '').trim().toLowerCase();
  if (String(s.code ?? '').toUpperCase() === 'DELIVERED') return true;
  if (s.id === 11) return true;
  return message === 'delivered';
}

/** Signature du webhook : HMAC-SHA256 (hexadécimal) du corps brut, clé = clé secrète de l'intégration */
export function verifySignature(rawBody: Buffer, signature: string | undefined, secret: string): boolean {
  if (!signature || !secret) return false;
  const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(signature.trim().toLowerCase(), 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}
