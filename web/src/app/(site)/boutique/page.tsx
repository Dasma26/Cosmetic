import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageLoader } from '@/components/ui/feedback';
import { ShopView } from '@/components/site/shop-view';
import { describe, pageMetadata } from '@/lib/seo';

export async function generateMetadata(): Promise<Metadata> {
  const { title, description } = await describe('shop');
  return pageMetadata({ title, description, path: '/boutique' });
}

export default function ShopPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <ShopView />
    </Suspense>
  );
}
