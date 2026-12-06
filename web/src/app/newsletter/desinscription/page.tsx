'use client';

import Link from 'next/link';
import { MailMinus } from 'lucide-react';
import { Logo } from '@/components/brand/brand';
import { useI18n } from '@/lib/i18n';

export default function NewsletterUnsubscribed() {
  const { t } = useI18n();
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="card-soft w-full max-w-md p-10 text-center">
        <Logo className="mb-6" />
        <MailMinus className="mx-auto mb-3 h-12 w-12 text-primary" />
        <h1 className="text-2xl font-semibold">{t('Vous êtes désinscrit(e)', 'You are unsubscribed')}</h1>
        <p className="mt-2 text-muted">{t("Vous ne recevrez plus nos e-mails d'actualité. Les messages liés à vos commandes et rendez-vous continuent d'arriver.", 'You will no longer receive our news emails. Messages about your orders and appointments will still arrive.')}</p>
        <Link href="/" className="btn btn-outline mt-6">
          {t("Retour à l'accueil", 'Back to home')}
        </Link>
      </div>
    </main>
  );
}
