/** Lecture de la configuration publique de la boutique côté serveur (manifest, icônes). */
export interface ServerSite {
  name: string;
  locale: string;
  primary: string;
  primaryDark: string;
  background: string;
  backgroundDark: string;
  description: string;
}

const FALLBACK: ServerSite = { name: 'Les Soins Dasma', locale: 'fr', primary: '#905C5D', primaryDark: '#C78F90', background: '#FFFFFF', backgroundDark: '#151112', description: 'Soins capillaires et rendez-vous coiffure' };
const HEX = /^#[0-9a-fA-F]{6}$/;

export async function fetchSite(): Promise<ServerSite> {
  const api = (process.env.API_URL || 'http://localhost:4000').replace(/\/$/, '');
  const tenant = process.env.NEXT_PUBLIC_TENANT ?? '';
  try {
    const res = await fetch(`${api}/site/config`, { headers: { ...(tenant ? { 'X-Tenant': tenant } : {}) }, next: { revalidate: 300 }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return FALLBACK;
    const c = (await res.json()) as { tenant?: { name?: string; defaultLocale?: string }; shop?: { name?: string }; theme?: { light?: Record<string, string>; dark?: Record<string, string> }; seo?: { defaultDescription?: string } };
    const pick = (v: string | undefined, fb: string) => (v && HEX.test(v) ? v : fb);
    return {
      name: c.shop?.name || c.tenant?.name || FALLBACK.name,
      locale: c.tenant?.defaultLocale || 'fr',
      primary: pick(c.theme?.light?.primary, FALLBACK.primary),
      primaryDark: pick(c.theme?.dark?.primary, FALLBACK.primaryDark),
      background: pick(c.theme?.light?.canvas ?? c.theme?.light?.background, FALLBACK.background),
      backgroundDark: pick(c.theme?.dark?.canvas ?? c.theme?.dark?.background, FALLBACK.backgroundDark),
      description: c.seo?.defaultDescription || FALLBACK.description,
    };
  } catch {
    return FALLBACK;
  }
}
