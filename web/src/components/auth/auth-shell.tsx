'use client';

import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import Link from 'next/link';
import { Calendar, Globe, Heart, House, Package, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { Logo, LangSwitch, ThemeToggle } from '@/components/brand/brand';
import { useI18n } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';

export function AuthShell({ children, audience = 'customer', title, subtitle }: { children: ReactNode; audience?: 'customer' | 'admin'; title: ReactNode; subtitle?: ReactNode }) {
  const { t } = useI18n();
  const { site } = useTheme();
  const perks =
    audience === 'admin'
      ? [
          { icon: Package, label: t('Commandes, expéditions et suivi colis', 'Orders, shipping and parcel tracking') },
          { icon: Calendar, label: t('Agenda des rendez-vous en glisser-déposer', 'Drag-and-drop appointment agenda') },
          { icon: Users, label: t('Clientes, équipe et contenu du site', 'Customers, team and site content') },
        ]
      : [
          { icon: Package, label: t('Suivez vos commandes et vos colis', 'Track your orders and parcels') },
          { icon: Calendar, label: t('Gérez vos rendez-vous coiffure', 'Manage your hair appointments') },
          { icon: Heart, label: t('Retrouvez vos favoris et vos adresses', 'Find your favourites and addresses') },
        ];

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      {/* Panneau marque */}
      <aside className="relative hidden overflow-hidden bg-primary text-on-primary lg:block">
        <motion.div className="absolute -left-24 -top-24 h-96 w-96 rounded-full bg-white/10 blur-3xl" animate={{ x: [0, 40, 0], y: [0, 30, 0] }} transition={{ duration: 14, repeat: Infinity, ease: 'easeInOut' }} />
        <motion.div className="absolute -bottom-32 right-0 h-[28rem] w-[28rem] rounded-full bg-black/15 blur-3xl" animate={{ x: [0, -30, 0], y: [0, -40, 0] }} transition={{ duration: 18, repeat: Infinity, ease: 'easeInOut' }} />
        <div className="relative flex h-full flex-col justify-between p-12 xl:p-16">
          <Link href="/" className="font-heading text-lg font-semibold uppercase tracking-[0.28em] transition hover:opacity-80">{site?.shop?.name ?? 'Les Soins Dasma'}</Link>
          <div>
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
              <Sparkles className="mb-5 h-8 w-8 opacity-80" />
              <h2 className="max-w-md text-4xl font-semibold leading-tight xl:text-5xl">{audience === 'admin' ? t('Votre atelier, bien rangé.', 'Your studio, neatly organised.') : t('Prenez soin de vos cheveux, simplement.', 'Take care of your hair, simply.')}</h2>
            </motion.div>
            <ul className="mt-10 space-y-4">
              {perks.map((p, i) => (
                <motion.li key={p.label} initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.25 + i * 0.1 }} className="flex items-center gap-3 text-[0.95rem]">
                  <span className="grid h-10 w-10 place-items-center rounded-2xl bg-white/15 backdrop-blur">
                    <p.icon className="h-5 w-5" />
                  </span>
                  {p.label}
                </motion.li>
              ))}
            </ul>
          </div>
          <p className="flex items-center gap-2 text-sm opacity-80">
            <ShieldCheck className="h-4 w-4" />
            {t('Connexion sécurisée', 'Secure sign-in')}
          </p>
        </div>
      </aside>

      {/* Formulaire : tout tient sur un écran de téléphone, sans défilement */}
      <main className="flex min-h-dvh flex-col px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-8 sm:py-5">
        <div className="mx-auto flex w-full max-w-md items-center justify-between lg:max-w-lg">
          <div className="lg:invisible">
            <Logo href="/" compact />
          </div>
          <div className="flex items-center gap-1">
            <Link href="/" className="btn btn-ghost btn-icon sm:hidden" aria-label={t('Retour au site', 'Back to the site')} title={t('Retour au site', 'Back to the site')}>
              <House className="h-5 w-5" />
            </Link>
            <Link href="/" className="btn btn-ghost btn-sm hidden sm:inline-flex">
              <Globe className="h-4 w-4" />
              {t('Retour au site', 'Back to the site')}
            </Link>
            <LangSwitch />
            <ThemeToggle />
          </div>
        </div>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center pb-[8vh] pt-5 sm:py-8 lg:max-w-lg">
          <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 240, damping: 26 }}>
            <h1 className="text-[1.7rem] font-semibold leading-tight sm:text-4xl">{title}</h1>
            {subtitle && <p className="mt-1.5 text-sm text-muted sm:mt-2 sm:text-base">{subtitle}</p>}
            <div className="mt-5 sm:mt-8">{children}</div>
          </motion.div>
        </div>
      </main>
    </div>
  );
}
