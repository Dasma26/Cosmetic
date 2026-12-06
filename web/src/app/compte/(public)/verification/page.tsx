import { Suspense } from 'react';
import { VerifyEmailView } from '@/components/auth/views';

export default function Page() {
  return (
    <Suspense>
      <VerifyEmailView />
    </Suspense>
  );
}
