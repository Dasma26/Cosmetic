'use client';

import { motion } from 'framer-motion';
import { CircleDollarSign, Gift, Wallet } from 'lucide-react';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import type { PaymentMode } from '@/lib/types';

/** Libellés et couleurs des 3 modes de réservation : gratuite, acompte, paiement intégral */
export function usePaymentModeMeta() {
  const { t } = useI18n();
  return {
    FREE: { label: t('Réservation gratuite', 'Free booking'), short: t('Gratuit', 'Free'), hint: t('Rien à payer en ligne', 'Nothing to pay online'), icon: Gift, tone: 'text-ok bg-ok/12 border-ok/30' },
    DEPOSIT: { label: t('Acompte', 'Deposit'), short: t('Acompte', 'Deposit'), hint: t('Le reste se règle sur place', 'The rest is paid on site'), icon: Wallet, tone: 'text-primary bg-primary/10 border-primary/25' },
    FULL: { label: t('Paiement intégral', 'Full payment'), short: t('Paiement intégral', 'Full payment'), hint: t('Réglé en ligne à la réservation', 'Paid online when booking'), icon: CircleDollarSign, tone: 'text-warn bg-warn/12 border-warn/30' },
  } satisfies Record<PaymentMode, { label: string; short: string; hint: string; icon: typeof Gift; tone: string }>;
}

/** Pastille compacte (cartes de prestations, récapitulatifs) */
export function PaymentModeBadge({ mode, amount, className }: { mode: PaymentMode; amount?: string; className?: string }) {
  const meta = usePaymentModeMeta()[mode];
  const Icon = meta.icon;
  return (
    <motion.span initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className={cx('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium', meta.tone, className)}>
      <Icon className="h-3.5 w-3.5" />
      {meta.short}{mode === 'DEPOSIT' && amount ? ` ${amount}` : ''}
    </motion.span>
  );
}
