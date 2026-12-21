/**
 * Données publiques lues CÔTÉ SERVEUR pour le référencement (Google lit le HTML envoyé par le serveur :
 * titres, descriptions, adresse, horaires et données structurées doivent donc y figurer dès le départ).
 * Aucun composant « client » ne doit importer ce fichier.
 */
import type { SiteConfig } from './types';
import type { PublicService } from './shop-types';
import type { MediaImage } from './types';

/** Adresse officielle du site : sert aux liens canoniques, au plan du site et aux données structurées */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://lessoinsdasma.fr').replace(/\/$/, '');

const API = () => (process.env.API_URL || 'http://localhost:4000').replace(/\/$/, '');
const TENANT = process.env.NEXT_PUBLIC_TENANT ?? '';

export interface Fetched<T> {
  data: T | null;
  /** 0 = API injoignable (réveil du serveur gratuit, coupure…) : à ne JAMAIS traiter comme « page introuvable » */
  status: number;
}

export async function fetchApi<T>(path: string, revalidate = 300): Promise<Fetched<T>> {
  try {
    const res = await fetch(`${API()}${path}`, {
      headers: { 'X-Locale': 'fr', ...(TENANT ? { 'X-Tenant': TENANT } : {}) },
      next: { revalidate },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return { data: null, status: res.status };
    return { data: (await res.json()) as T, status: res.status };
  } catch {
    return { data: null, status: 0 };
  }
}

export const getConfig = async () => (await fetchApi<SiteConfig>('/site/config')).data;
export const getServices = async () => (await fetchApi<PublicService[]>('/booking/services')).data ?? [];

export interface GalleryPhoto {
  id: string;
  caption: string | null;
  service: { id: string; slug: string; name: string } | null;
  media: MediaImage;
}
export const getGallery = async (limit = 12, serviceId?: string) =>
  (await fetchApi<GalleryPhoto[]>(`/site/gallery?limit=${limit}${serviceId ? `&serviceId=${encodeURIComponent(serviceId)}` : ''}`)).data ?? [];

export interface FaqItem {
  id: string;
  category: string | null;
  question: string;
  answer: string;
}
export const getFaq = async () => (await fetchApi<FaqItem[]>('/site/faq')).data ?? [];

// ─── Textes ────────────────────────────────────────────────────────────────

/** Texte français d'un champ multilingue { fr, en } (ou d'une simple chaîne) */
export function L(v: unknown, fallback = ''): string {
  if (typeof v === 'string') return v.trim();
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    const pick = (typeof o.fr === 'string' && o.fr.trim()) || Object.values(o).find((x) => typeof x === 'string' && x.trim());
    if (typeof pick === 'string') return pick.trim();
  }
  return fallback;
}

export const stripHtml = (html: string) =>
  html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

/** Coupe proprement à la fin d'un mot (Google affiche ~155 caractères de description) */
export function clip(text: string, max = 158): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 25)).replace(/[,;:.\s-]+$/, '')}…`;
}

export const absUrl = (u?: string | null): string | undefined => {
  if (!u) return undefined;
  if (/^https?:\/\//i.test(u)) return u;
  return u.startsWith('/') ? `${SITE_URL}${u}` : undefined;
};

export const eur = (cents: number) => `${(cents / 100).toLocaleString('fr-FR', { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })} €`;

export function durationLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h} h${m ? String(m).padStart(2, '0') : ''}` : `${m} min`;
}

// ─── Identité du salon (venue des Réglages de l'administration) ────────────

export interface SalonInfo {
  name: string;
  phone: string | null;
  email: string | null;
  street: string | null;
  postalCode: string | null;
  city: string | null;
  country: string;
  /** « Rue du Verger 4, 78440 Jambville » */
  fullAddress: string | null;
  latitude: number | null;
  longitude: number | null;
  googleProfileUrl: string | null;
  googleReviewUrl: string | null;
  sameAs: string[];
  timezone: string;
  hours: { weekday: number; startTime: string; endTime: string }[];
}

const httpUrl = (v: unknown): string | null => (typeof v === 'string' && /^https?:\/\/\S+$/i.test(v.trim()) ? v.trim() : null);
const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v.replace(',', '.')) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) ? n : null;
};

export function salonInfo(config: SiteConfig | null): SalonInfo {
  const shop = config?.shop;
  const seo = config?.seo ?? {};
  const a = (shop?.address ?? {}) as Record<string, string>;
  const street = a.line1?.trim() || null;
  const postalCode = a.postalCode?.trim() || null;
  const city = a.city?.trim() || null;
  const fullAddress = street ? [street, [postalCode, city].filter(Boolean).join(' ')].filter(Boolean).join(', ') : null;
  const extra = Array.isArray(seo.sameAs) ? seo.sameAs : typeof seo.sameAs === 'string' ? seo.sameAs.split(/\s+/) : [];
  const socials = Object.values(shop?.socials ?? {});
  const sameAs = Array.from(new Set([httpUrl(seo.googleProfileUrl), ...socials.map(httpUrl), ...extra.map(httpUrl)].filter((x): x is string => !!x)));
  return {
    name: shop?.name?.trim() || 'Les Soins Dasma',
    phone: shop?.phone?.trim() || null,
    email: shop?.email?.trim() || null,
    street,
    postalCode,
    city,
    country: a.country?.trim() || 'FR',
    fullAddress,
    latitude: num(seo.latitude),
    longitude: num(seo.longitude),
    googleProfileUrl: httpUrl(seo.googleProfileUrl),
    googleReviewUrl: httpUrl(seo.googleReviewUrl),
    sameAs,
    timezone: config?.tenant?.timezone || 'Europe/Paris',
    hours: config?.booking?.hours ?? [],
  };
}

/** Numéro au format international pour les données structurées et les liens tel: */
export function intlPhone(phone: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) return digits;
  if (digits.startsWith('00')) return `+${digits.slice(2)}`;
  if (digits.startsWith('0')) return `+33${digits.slice(1)}`;
  return digits || null;
}

export const DAYS_FR = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
export const DAYS_SCHEMA = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** Jours regroupés par plage identique : « lundi, mardi, jeudi, vendredi : 09:00–18:00 » */
export function groupHours(hours: SalonInfo['hours']) {
  const groups = new Map<string, { opens: string; closes: string; days: number[] }>();
  for (const h of hours) {
    const key = `${h.startTime}-${h.endTime}`;
    const g = groups.get(key) ?? { opens: h.startTime, closes: h.endTime, days: [] };
    if (!g.days.includes(h.weekday)) g.days.push(h.weekday);
    groups.set(key, g);
  }
  return Array.from(groups.values());
}

/** Phrase courte pour les descriptions : « à Jambville » */
export const inCity = (s: SalonInfo) => (s.city ? ` à ${s.city}` : '');

/** Trois prestations les plus en vue, pour des descriptions qui parlent du vrai contenu du salon */
export const topServiceNames = (services: PublicService[], n = 3) =>
  services
    .slice(0, n)
    .map((s) => L(s.name).replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
