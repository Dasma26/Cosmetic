import { Suspense } from 'react';
import { RegisterView } from '@/components/auth/views';

export default function Page() {
  return (
    <Suspense>
      <RegisterView />
    </Suspense>
  );
}
