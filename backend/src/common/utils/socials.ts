/** Réseaux sociaux gérés depuis Réglages → Réseaux sociaux */
export const SOCIAL_KEYS = ['instagram', 'tiktok', 'facebook', 'linkedin', 'youtube', 'whatsapp'] as const;
export type SocialKey = (typeof SOCIAL_KEYS)[number];

const WHATSAPP = /^\+?[0-9][0-9 ().-]{5,19}$/;

/** Lien http(s) valide (jamais javascript:, data:…) */
export function isHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return (u.protocol === 'https:' || u.protocol === 'http:') && !!u.hostname.includes('.');
  } catch {
    return false;
  }
}

/**
 * Contrôle (et nettoie, en place) les liens saisis dans l'administration.
 * Retourne un message d'erreur, ou null si tout est correct.
 */
export function validateSocials(input: unknown): string | null {
  if (input === undefined) return null;
  if (!input || typeof input !== 'object' || Array.isArray(input)) return 'Réseaux sociaux invalides';
  const obj = input as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (!(SOCIAL_KEYS as readonly string[]).includes(key)) {
      delete obj[key];
      continue;
    }
    const raw = obj[key];
    if (raw === null || raw === undefined || (typeof raw === 'string' && !raw.trim())) {
      obj[key] = null;
      continue;
    }
    if (typeof raw !== 'string') return `Lien ${key} invalide`;
    const value = raw.trim();
    if (value.length > 300) return `Le lien ${key} est trop long`;
    if (key === 'whatsapp') {
      if (!WHATSAPP.test(value) && !isHttpUrl(value)) return 'WhatsApp : saisissez un numéro (ex. +33 6 12 34 56 78) ou un lien wa.me';
    } else if (!isHttpUrl(value)) {
      return `${key[0].toUpperCase()}${key.slice(1)} : le lien doit commencer par https://`;
    }
    obj[key] = value;
  }
  return null;
}

/** Version publique : uniquement des liens sûrs, jamais d'autre schéma que http(s). */
export function publicSocials(input: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!input || typeof input !== 'object') return out;
  for (const key of SOCIAL_KEYS) {
    const v = (input as Record<string, unknown>)[key];
    if (typeof v !== 'string' || !v.trim()) continue;
    const value = v.trim();
    if (/^[a-z][a-z0-9+.-]*:/i.test(value) && !/^https?:\/\//i.test(value)) continue;
    out[key] = value;
  }
  return out;
}
