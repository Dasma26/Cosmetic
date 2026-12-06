import { Suspense } from 'react';
import { PageLoader } from '@/components/ui/feedback';
import { ConfirmationView } from '@/components/site/confirmation-view';

export default function ConfirmationPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <ConfirmationView />
    </Suspense>
  );
}
