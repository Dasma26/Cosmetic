import type { Metadata } from 'next';
import { InstallPage } from '@/components/site/install-page';
import { pageMetadata } from '@/lib/seo';

// Page à partager aux clientes : utile, mais sans intérêt pour Google
export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata({ title: 'Installer l’application', path: '/installer', noindex: true });
}

export default function InstallerPage() {
  return <InstallPage />;
}
