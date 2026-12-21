import type { Metadata } from 'next';
import { LocatorPage } from '@/components/site/reseller/locator-page';
import { describe, pageMetadata } from '@/lib/seo';

export async function generateMetadata(): Promise<Metadata> {
  const { title, description } = await describe('locator');
  return pageMetadata({ title, description, path: '/ou-nous-trouver' });
}

export default function Page() {
  return <LocatorPage />;
}
