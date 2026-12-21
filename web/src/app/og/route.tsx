import { ImageResponse } from 'next/og';
import { DEFAULT_MARK } from '@/lib/brand-assets';
import { SITE_URL, getConfig, getServices, salonInfo, topServiceNames } from '@/lib/seo-data';
import { fetchSite } from '@/lib/site-server';

export const revalidate = 3600;

/**
 * Image de partage par défaut (1200×630) : celle qu'affichent WhatsApp, Facebook, iMessage, Google Discover…
 * quand on envoie un lien du site. Une image téléversée dans Réglages → Référencement la remplace.
 */
export async function GET(req: Request) {
  const origin = new URL(req.url).origin;
  const [site, config, services] = await Promise.all([fetchSite(), getConfig(), getServices()]);
  const s = salonInfo(config);
  const names = topServiceNames(services, 3).join('  ·  ');
  let mark: string | null = null;
  if (DEFAULT_MARK) {
    try {
      const r = await fetch(new URL(DEFAULT_MARK, origin));
      if (r.ok) mark = `data:image/png;base64,${Buffer.from(await r.arrayBuffer()).toString('base64')}`;
    } catch {
      mark = null;
    }
  }
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 72, color: '#ffffff', background: `linear-gradient(135deg, ${site.primary}, ${site.primary}cc 60%, #2b2223)` }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
          {mark ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={mark} alt="" width={36} height={110} style={{ width: 36, height: 110 }} />
          ) : null}
          <div style={{ display: 'flex', fontSize: 30, letterSpacing: 8, textTransform: 'uppercase', opacity: 0.85 }}>{s.city ? `Salon · ${s.city}` : 'Soins capillaires'}</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          <div style={{ display: 'flex', fontSize: 104, fontWeight: 700, lineHeight: 1.05, letterSpacing: -2 }}>{s.name}</div>
          {names ? <div style={{ display: 'flex', fontSize: 38, opacity: 0.9 }}>{names}</div> : null}
          <div style={{ display: 'flex', fontSize: 30, opacity: 0.8 }}>{`Réservation en ligne · ${new URL(SITE_URL).host}`}</div>
        </div>
      </div>
    ),
    { width: 1200, height: 630, headers: { 'Cache-Control': 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400' } },
  );
}
