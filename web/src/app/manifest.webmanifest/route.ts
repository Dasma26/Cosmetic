import { fetchSite } from '@/lib/site-server';

export const revalidate = 300;

/** Manifeste PWA généré à partir de la boutique (nom, couleurs, langue) : white-label, rien d'écrit en dur. */
export async function GET() {
  const s = await fetchSite();
  const fr = s.locale.startsWith('fr');
  const manifest = {
    id: '/',
    name: s.name,
    short_name: s.name.length > 14 ? s.name.split(/\s+/).filter((w) => w.length > 3).slice(0, 2).join(' ') || s.name.slice(0, 12) : s.name,
    description: s.description,
    lang: s.locale,
    dir: 'ltr',
    start_url: '/?source=pwa',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: s.background,
    theme_color: s.primary,
    categories: ['shopping', 'beauty', 'lifestyle'],
    icons: [
      { src: '/pwa/icon?size=192', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/pwa/icon?size=512', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/pwa/icon?size=192&maskable=1', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/pwa/icon?size=512&maskable=1', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: fr ? 'Boutique' : 'Shop', url: '/boutique?source=pwa', icons: [{ src: '/pwa/icon?size=192', sizes: '192x192', type: 'image/png' }] },
      { name: fr ? 'Prendre rendez-vous' : 'Book an appointment', url: '/rendez-vous?source=pwa', icons: [{ src: '/pwa/icon?size=192', sizes: '192x192', type: 'image/png' }] },
      { name: fr ? 'Mon panier' : 'My cart', url: '/panier?source=pwa', icons: [{ src: '/pwa/icon?size=192', sizes: '192x192', type: 'image/png' }] },
      { name: fr ? 'Mon compte' : 'My account', url: '/compte?source=pwa', icons: [{ src: '/pwa/icon?size=192', sizes: '192x192', type: 'image/png' }] },
    ],
  };
  return new Response(JSON.stringify(manifest), { headers: { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'public, max-age=300, s-maxage=300, stale-while-revalidate=86400' } });
}
