import { Suspense } from 'react';
import { PageLoader } from '@/components/ui/feedback';
import { AppointmentsHistoryView } from './view';

export default function Page() {
  return (
    <Suspense fallback={<PageLoader />}>
      <AppointmentsHistoryView />
    </Suspense>
  );
}
