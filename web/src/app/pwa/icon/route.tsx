import { ImageResponse } from 'next/og';
import { DEFAULT_MARK } from '@/lib/brand-assets';
import { fetchSite } from '@/lib/site-server';

export const revalidate = 3600;

const monogram = (name: string): string => {
  const words = name.split(/\s+/).filter(Boolean);
  const big = words.filter((w) => w.length > 3);
  const src = big.length >= 2 ? big.slice(0, 2) : words.slice(0, 2);
  return src.map((w) => w[0]).join('').toUpperCase() || 'S';
};

/** Icône de l'application (PNG) : monogramme de la boutique sur sa couleur principale. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const size = [180, 192, 512].includes(Number(url.searchParams.get('size'))) ? Number(url.searchParams.get('size')) : 512;
  const maskable = url.searchParams.get('maskable') === '1';
  const admin = url.searchParams.get('admin') === '1';
  const s = await fetchSite();
  const text = monogram(s.name);
  // Pictogramme de la marque (public/brand) : utilisé à la place du monogramme s'il est disponible
  let mark: string | null = null;
  if (DEFAULT_MARK) {
    try {
      const r = await fetch(new URL(DEFAULT_MARK, url.origin));
      if (r.ok) mark = `data:image/png;base64,${Buffer.from(await r.arrayBuffer()).toString('base64')}`;
    } catch {
      mark = null;
    }
  }
  const circle = size * (maskable ? 0.62 : 0.72) * (admin ? 0.88 : 1);
  const markH = circle * 0.72;
  const markW = markH * (89 / 293);
  // Zone de sécurité des icônes « maskable » : le contenu reste dans le cercle central de 80 %
  const fontSize = Math.round(size * (maskable ? 0.3 : 0.4) * (text.length > 1 ? 0.9 : 1.15));
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: admin ? 'linear-gradient(145deg, #2b2223, #4a3436)' : `linear-gradient(145deg, ${s.primary}, ${s.primary}dd)`, color: '#ffffff', position: 'relative' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: size * (maskable ? 0.62 : 0.72) * (admin ? 0.88 : 1), height: size * (maskable ? 0.62 : 0.72) * (admin ? 0.88 : 1), marginBottom: admin ? size * 0.09 : 0, borderRadius: '50%', border: `${Math.max(2, Math.round(size * 0.012))}px solid rgba(255,255,255,0.55)`, fontSize, fontWeight: 700, letterSpacing: -2 }}>
          {mark ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={mark} alt="" width={Math.round(markW)} height={Math.round(markH)} style={{ width: markW, height: markH }} />
          ) : (
            text
          )}
        </div>
        {admin && <div style={{ position: 'absolute', bottom: size * (maskable ? 0.17 : 0.1), display: 'flex', fontSize: Math.round(size * 0.075), letterSpacing: size * 0.012, fontWeight: 700, color: s.primaryDark }}>ADMIN</div>}
      </div>
    ),
    { width: size, height: size, headers: { 'Cache-Control': 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400' } },
  );
}
