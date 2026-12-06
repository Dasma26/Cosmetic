'use client';

import { Suspense, use } from 'react';
import { PageLoader } from '@/components/ui/feedback';
import { ShopView } from '@/components/site/shop-view';

export default function CategoryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  return (
    <Suspense fallback={<PageLoader />}>
      <ShopView category={slug} />
    </Suspense>
  );
}
