import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Providers } from '@/components/providers';
import './globals.css';

export const metadata: Metadata = {
  title: 'Les Soins Dasma',
  description: 'Soins capillaires et rendez-vous coiffure',
  robots: { index: true, follow: true },
  manifest: '/manifest.webmanifest',
  applicationName: 'Les Soins Dasma',
  appleWebApp: { capable: true, title: 'Les Soins Dasma', statusBarStyle: 'default' },
  formatDetection: { telephone: false },
  icons: { icon: [{ url: '/pwa/icon?size=192', sizes: '192x192', type: 'image/png' }], apple: [{ url: '/pwa/icon?size=180', sizes: '180x180', type: 'image/png' }] },
};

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

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: NO_FLASH }} />
        <script dangerouslySetInnerHTML={{ __html: EARLY_INSTALL }} />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
