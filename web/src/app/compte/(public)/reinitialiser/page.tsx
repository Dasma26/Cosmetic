import { Suspense } from 'react';
import { ResetPasswordView } from '@/components/auth/views';

export default function Page() {
  return (
    <Suspense>
      <ResetPasswordView audience="customer" />
    </Suspense>
  );
}
