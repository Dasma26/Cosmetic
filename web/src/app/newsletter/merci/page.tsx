'use client';

import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';
import { Logo } from '@/components/brand/brand';
import { useI18n } from '@/lib/i18n';

export default function NewsletterThanks() {
  const { t } = useI18n();
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="card-soft w-full max-w-md p-10 text-center">
        <Logo className="mb-6" />
        <CheckCircle2 className="mx-auto mb-3 h-12 w-12 text-ok" />
        <h1 className="text-2xl font-semibold">{t('Inscription confirmée', 'Subscription confirmed')}</h1>
        <p className="mt-2 text-muted">{t('Merci ! Vous recevrez bientôt nos nouveautés et conseils.', 'Thank you! You will soon receive our news and tips.')}</p>
        <Link href="/" className="btn btn-primary mt-6">
          {t("Retour à l'accueil", 'Back to home')}
        </Link>
      </div>
    </main>
  );
}
