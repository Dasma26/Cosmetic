/** Réseaux sociaux de la boutique : ordre d'affichage, libellés et outils de saisie. */

export const SOCIAL_KEYS = ['instagram', 'tiktok', 'facebook', 'linkedin', 'youtube', 'whatsapp'] as const;
export type SocialKey = (typeof SOCIAL_KEYS)[number];

export const SOCIAL_META: Record<SocialKey, { label: string; placeholder: string; example: string; domains: RegExp }> = {
  instagram: { label: 'Instagram', placeholder: 'https://www.instagram.com/lessoinsdasma', example: '@lessoinsdasma', domains: /(^|\.)instagram\.com$/i },
  tiktok: { label: 'TikTok', placeholder: 'https://www.tiktok.com/@lessoinsdasma', example: '@lessoinsdasma', domains: /(^|\.)tiktok\.com$/i },
  facebook: { label: 'Facebook', placeholder: 'https://www.facebook.com/lessoinsdasma', example: 'lessoinsdasma', domains: /(^|\.)(facebook\.com|fb\.com|fb\.me)$/i },
  linkedin: { label: 'LinkedIn', placeholder: 'https://www.linkedin.com/company/lessoinsdasma', example: 'lessoinsdasma', domains: /(^|\.)(linkedin\.com|lnkd\.in)$/i },
  youtube: { label: 'YouTube', placeholder: 'https://www.youtube.com/@lessoinsdasma', example: '@lessoinsdasma', domains: /(^|\.)(youtube\.com|youtu\.be)$/i },
  whatsapp: { label: 'WhatsApp', placeholder: '+33 6 12 34 56 78', example: '+33612345678', domains: /(^|\.)(wa\.me|whatsapp\.com)$/i },
};

/**
 * Transforme ce que la personne a saisi (adresse complète, « instagram.com/x », « @pseudo », numéro)
 * en lien complet et cliquable. Retourne null si le champ est vide.
 */
export function normalizeSocial(key: SocialKey, input: string | null | undefined): string | null {
  const raw = (input ?? '').trim();
  if (!raw) return null;
  if (key === 'whatsapp') {
    if (/^https?:\/\//i.test(raw)) return raw;
    const digits = raw.replace(/[^\d+]/g, '');
    return digits || null;
  }
  if (/^https?:\/\//i.test(raw)) return raw;
  // « instagram.com/xyz », « www.facebook.com/xyz »
  if (/^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/|$)/i.test(raw) && !raw.startsWith('@')) return `https://${raw}`;
  const h = raw.replace(/^@/, '').replace(/\s+/g, '');
  if (!h) return null;
  switch (key) {
    case 'instagram': return `https://www.instagram.com/${h}`;
    case 'tiktok': return `https://www.tiktok.com/@${h}`;
    case 'facebook': return `https://www.facebook.com/${h}`;
    case 'linkedin': return `https://www.linkedin.com/company/${h}`;
    case 'youtube': return `https://www.youtube.com/@${h}`;
  }
}

/** Lien à ouvrir pour un client (gère aussi les anciennes valeurs enregistrées sous forme de pseudo). */
export function socialHref(key: string, value: string): string | null {
  if (!(SOCIAL_KEYS as readonly string[]).includes(key)) return null;
  const k = key as SocialKey;
  if (k === 'whatsapp') {
    if (/^https?:\/\//i.test(value)) return value;
    const digits = value.replace(/\D/g, '');
    return digits ? `https://wa.me/${digits}` : null;
  }
  const url = normalizeSocial(k, value);
  return url && /^https?:\/\//i.test(url) ? url : null;
}

/** Statut d'un champ : vide, valide, ou adresse qui ne ressemble pas au réseau choisi. */
export function socialStatus(key: SocialKey, input: string | null | undefined): 'empty' | 'ok' | 'mismatch' | 'invalid' {
  const raw = (input ?? '').trim();
  if (!raw) return 'empty';
  const url = normalizeSocial(key, raw);
  if (!url) return 'invalid';
  if (key === 'whatsapp') {
    if (/^https?:\/\//i.test(url)) return SOCIAL_META.whatsapp.domains.test(new URL(url).hostname) ? 'ok' : 'mismatch';
    return /^\+?\d{6,15}$/.test(url) ? 'ok' : 'invalid';
  }
  try {
    const u = new URL(url);
    if (!u.hostname.includes('.')) return 'invalid';
    return SOCIAL_META[key].domains.test(u.hostname) ? 'ok' : 'mismatch';
  } catch {
    return 'invalid';
  }
}

/** Liens publics ordonnés, prêts à afficher */
export function publicSocials(socials: Record<string, string> | null | undefined): { key: SocialKey; href: string; label: string }[] {
  const out: { key: SocialKey; href: string; label: string }[] = [];
  for (const key of SOCIAL_KEYS) {
    const v = socials?.[key];
    if (!v) continue;
    const href = socialHref(key, v);
    if (href) out.push({ key, href, label: SOCIAL_META[key].label });
  }
  return out;
}
