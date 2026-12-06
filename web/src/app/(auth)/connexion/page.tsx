import { Suspense } from 'react';
import { LoginView } from '@/components/auth/views';

export default function Page() {
  return (
    <Suspense>
      <LoginView audience="customer" />
    </Suspense>
  );
}
