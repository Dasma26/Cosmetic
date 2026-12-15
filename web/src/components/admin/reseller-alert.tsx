'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import { ArrowRight, BellRing, Handshake } from 'lucide-react';
import { useI18n } from '@/lib/i18n';

const label = (n: number, t: (fr: string, en: string) => string) =>
  n === 1 ? t('1 nouvelle demande de revendeur', '1 new reseller application') : t(`${n} nouvelles demandes de revendeur`, `${n} new reseller applications`);

/** Grande carte « respirante » en tête du tableau de bord : impossible à manquer */
export function ResellerAlertCard({ count }: { count: number }) {
  const { t } = useI18n();
  if (count <= 0) return null;
  return (
    <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="relative">
      {/* halo qui respire */}
      <motion.span aria-hidden className="absolute -inset-1.5 rounded-[2rem] bg-primary/25 blur-md" animate={{ opacity: [0.25, 0.85, 0.25], scale: [0.99, 1.02, 0.99] }} transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }} />
      <motion.div animate={{ scale: [1, 1.012, 1] }} transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }} className="relative">
        <Link href="/admin/revendeurs" className="relative flex items-center gap-3 overflow-hidden rounded-3xl bg-primary p-4 text-on-primary shadow-lg sm:gap-4 sm:p-5">
          <motion.span aria-hidden className="pointer-events-none absolute inset-y-0 -left-1/3 w-1/3 -skew-x-12 bg-white/20" animate={{ x: ['0%', '450%'] }} transition={{ duration: 3.2, repeat: Infinity, repeatDelay: 1.2, ease: 'easeInOut' }} />
          <span className="relative grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/20 sm:h-14 sm:w-14">
            <Handshake className="h-6 w-6 sm:h-7 sm:w-7" />
            <span className="absolute -right-1.5 -top-1.5 grid h-6 min-w-6 place-items-center rounded-full bg-white px-1 text-xs font-bold text-primary">
              <motion.span className="absolute inset-0 rounded-full bg-white" animate={{ scale: [1, 1.9], opacity: [0.7, 0] }} transition={{ duration: 1.5, repeat: Infinity, ease: 'easeOut' }} />
              <span className="relative">{count}</span>
            </span>
          </span>
          <span className="relative min-w-0 flex-1">
            <span className="block text-sm font-semibold sm:text-base">{label(count, t)}</span>
            <span className="block text-xs opacity-90 sm:text-sm">{t('À étudier et valider pour ouvrir leur espace.', 'Review and approve to open their area.')}</span>
          </span>
          <ArrowRight className="relative h-5 w-5 shrink-0" />
        </Link>
      </motion.div>
    </motion.div>
  );
}

/** Bandeau fin et pulsant, affiché sur toutes les pages d'administration tant qu'il reste des demandes */
export function ResellerAlertBar({ count }: { count: number }) {
  const { t } = useI18n();
  if (count <= 0) return null;
  return (
    <motion.div initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} className="mb-4">
      <Link href="/admin/revendeurs" className="flex items-center gap-2.5 rounded-2xl border border-primary/40 bg-primary/10 px-3 py-2.5 text-sm font-medium text-primary transition-colors hover:bg-primary/15">
        <span className="relative grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary text-on-primary">
          <motion.span aria-hidden className="absolute inset-0 rounded-full bg-primary" animate={{ scale: [1, 1.7], opacity: [0.6, 0] }} transition={{ duration: 1.4, repeat: Infinity, ease: 'easeOut' }} />
          <BellRing className="relative h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1 truncate">{count === 1 ? t('1 demande de revendeur', '1 reseller application') : t(`${count} demandes de revendeur`, `${count} reseller applications`)}</span>
        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold">{t('Voir', 'View')}<ArrowRight className="h-3.5 w-3.5" /></span>
      </Link>
    </motion.div>
  );
}
