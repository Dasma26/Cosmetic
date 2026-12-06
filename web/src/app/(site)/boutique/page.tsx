import { Suspense } from 'react';
import { PageLoader } from '@/components/ui/feedback';
import { ShopView } from '@/components/site/shop-view';

export default function ShopPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <ShopView />
    </Suspense>
  );
}
