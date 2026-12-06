import { Suspense } from 'react';
import { PageLoader } from '@/components/ui/feedback';
import { TrackView } from '@/components/site/track-view';

export default function TrackPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <TrackView />
    </Suspense>
  );
}
