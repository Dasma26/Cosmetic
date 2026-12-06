'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { PageLoader } from '@/components/ui/feedback';

/** Point d'entrée : oriente vers l'espace administration, l'espace cliente ou la connexion */
export default function HomePage() {
  const { status, isAdmin } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (status === 'loading') return;
    router.replace(status === 'authenticated' ? (isAdmin ? '/admin' : '/compte') : '/connexion');
  }, [status, isAdmin, router]);
  return <PageLoader />;
}
