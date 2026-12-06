import { Suspense } from 'react';
import { PageLoader } from '@/components/ui/feedback';
import { OrdersView } from './view';

export default function Page() {
  return (
    <Suspense fallback={<PageLoader />}>
      <OrdersView />
    </Suspense>
  );
}
