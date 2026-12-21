import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageLoader } from '@/components/ui/feedback';
import { BookingView } from '@/components/site/booking-view';
import { describe, pageMetadata } from '@/lib/seo';

export async function generateMetadata(): Promise<Metadata> {
  const { title, description } = await describe('booking');
  return pageMetadata({ title, description, path: '/rendez-vous' });
}

export default function BookingPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <BookingView />
    </Suspense>
  );
}
