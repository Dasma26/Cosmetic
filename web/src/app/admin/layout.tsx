import type { Metadata } from 'next';
import type { ReactNode } from 'react';

// L'administration est une application à part : manifeste, icône et titre propres, jamais indexée.
export const metadata: Metadata = {
  title: { default: 'Administration', template: '%s · Administration' },
  robots: { index: false, follow: false },
  manifest: '/admin/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Gestion', statusBarStyle: 'default' },
  icons: { icon: [{ url: '/pwa/icon?size=192&admin=1', sizes: '192x192', type: 'image/png' }], apple: [{ url: '/pwa/icon?size=180&admin=1', sizes: '180x180', type: 'image/png' }] },
};

export default function AdminRootLayout({ children }: { children: ReactNode }) {
  return children;
}
