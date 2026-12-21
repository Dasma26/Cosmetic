import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { JsonLd } from '@/components/seo/json-ld';
import { Providers } from '@/components/providers';
import { SITE_URL, absUrl, getConfig, getGallery, getServices, salonInfo } from '@/lib/seo-data';
import { resolvedDefaults, salonJsonLd, websiteJsonLd } from '@/lib/seo';
import './globals.css';

/**
 * Référencement : titre, description, aperçu de partage et code de validation Google viennent de
 * Réglages → Référencement (SEO). Tant que rien n'y est saisi, un texte est généré à partir de
 * l'adresse et des prestations du salon.
 */
export async function generateMetadata(): Promise<Metadata> {
  const [config, services] = await Promise.all([getConfig(), getServices()]);
  const s = salonInfo(config);
  const seo = config?.seo ?? {};
  const { title, description } = resolvedDefaults(config, services);
  const share = absUrl(typeof seo.shareImageUrl === 'string' ? seo.shareImageUrl : undefined) ?? `${SITE_URL}/og`;
  const verification = typeof seo.googleSiteVerification === 'string' ? seo.googleSiteVerification.trim() : '';
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: title, template: `%s — ${s.name}` },
    description,
    robots: { index: true, follow: true, googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1, 'max-video-preview': -1 } },
    ...(verification ? { verification: { google: verification } } : {}),
    manifest: '/manifest.webmanifest',
    applicationName: s.name,
    appleWebApp: { capable: true, title: s.name, statusBarStyle: 'default' },
    formatDetection: { telephone: false },
    openGraph: { type: 'website', locale: 'fr_FR', siteName: s.name, url: SITE_URL, title, description, images: [{ url: share, width: 1200, height: 630, alt: s.name }] },
    twitter: { card: 'summary_large_image', title, description, images: [share] },
    icons: { icon: [{ url: '/pwa/icon?size=192', sizes: '192x192', type: 'image/png' }], apple: [{ url: '/pwa/icon?size=180', sizes: '180x180', type: 'image/png' }] },
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#151112' },
  ],
};

// Applique le thème mémorisé avant le premier affichage : pas d'éclair blanc en mode sombre
const NO_FLASH = `try{var m=localStorage.getItem('dasma-theme');if(m==='dark'||(m==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches)){document.documentElement.classList.add('dark')}}catch(e){}`;

// Garde de côté la proposition d'installation du navigateur : elle peut arriver avant que la page soit prête
const EARLY_INSTALL = `window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__dasmaBip=e});`;

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [config, services, gallery] = await Promise.all([getConfig(), getServices(), getGallery(3)]);
  const s = salonInfo(config);
  const photos = gallery.map((g) => absUrl(g.media.jpegUrl ?? g.media.url)).filter((x): x is string => !!x);
  return (
    <html lang="fr" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: NO_FLASH }} />
        <script dangerouslySetInnerHTML={{ __html: EARLY_INSTALL }} />
      </head>
      <body>
        {/* Fiche d'établissement lisible par Google : nom, adresse, téléphone, horaires, prestations, réservation */}
        <JsonLd data={[websiteJsonLd(s.name), salonJsonLd(config, services, photos)]} />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
