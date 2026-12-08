import { Suspense } from 'react';
import { ForgotPasswordView } from '@/components/auth/views';

export default function Page() {
  return (
    <Suspense>
      <ForgotPasswordView audience="customer" />
    </Suspense>
  );
}
