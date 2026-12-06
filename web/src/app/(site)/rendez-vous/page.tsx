import { Suspense } from 'react';
import { PageLoader } from '@/components/ui/feedback';
import { BookingView } from '@/components/site/booking-view';

export default function BookingPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <BookingView />
    </Suspense>
  );
}
