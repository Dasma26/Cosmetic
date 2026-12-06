import { fetchSite } from '@/lib/site-server';

export const revalidate = 300;

/** Manifeste de l'application « Administration » : s'installe à part du site, s'ouvre directement sur /admin. */
export async function GET() {
  const s = await fetchSite();
  const fr = s.locale.startsWith('fr');
  const icon = (size: number, extra = '') => ({ src: `/pwa/icon?size=${size}&admin=1${extra}`, sizes: `${size}x${size}`, type: 'image/png' });
  const manifest = {
    id: '/admin',
    name: `${s.name} — ${fr ? 'Administration' : 'Admin'}`,
    short_name: fr ? 'Gestion' : 'Admin',
    description: fr ? 'Commandes, rendez-vous, messages et catalogue de la boutique.' : 'Orders, appointments, messages and catalogue.',
    lang: s.locale,
    dir: 'ltr',
    start_url: '/admin?source=pwa',
    scope: '/admin',
    display: 'standalone',
    background_color: s.background,
    theme_color: s.primary,
    categories: ['business', 'productivity'],
    icons: [{ ...icon(192), purpose: 'any' }, { ...icon(512), purpose: 'any' }, { ...icon(192, '&maskable=1'), purpose: 'maskable' }, { ...icon(512, '&maskable=1'), purpose: 'maskable' }],
    shortcuts: [
      { name: fr ? 'Commandes' : 'Orders', url: '/admin/commandes?source=pwa', icons: [icon(192)] },
      { name: fr ? 'Agenda' : 'Agenda', url: '/admin/agenda?source=pwa', icons: [icon(192)] },
      { name: fr ? 'Messages' : 'Messages', url: '/admin/messages?source=pwa', icons: [icon(192)] },
      { name: fr ? 'Paniers abandonnés' : 'Abandoned carts', url: '/admin/paniers?source=pwa', icons: [icon(192)] },
    ],
  };
  return new Response(JSON.stringify(manifest), { headers: { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'public, max-age=300, s-maxage=300, stale-while-revalidate=86400' } });
}
