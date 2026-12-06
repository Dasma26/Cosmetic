'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { ArrowRight, Bell, Calendar, Gift, Heart, MapPin, Package, PartyPopper, Sparkles } from 'lucide-react';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { orderStatusMeta, appointmentStatusMeta } from '@/lib/status';
import type { AppointmentStatus, Localized, OrderStatus } from '@/lib/types';
import { Badge, ErrorState, Skeleton } from '@/components/ui/feedback';
import { cx } from '@/lib/format';

interface Overview {
  user: { firstName: string | null; lastName: string | null; email: string; loyaltyPoints: number; memberSince: string };
  nextAppointment: { id: string; number: string; startAt: string; status: AppointmentStatus; service: { name: Localized; slug: string } } | null;
  lastOrders: { id: string; number: string; status: OrderStatus; totalCents: number; createdAt: string }[];
  ordersCount: number;
  unreadNotifications: number;
}

export default function AccountHome() {
  const { t, L, money, date, dateTime } = useI18n();
  const [welcome, setWelcome] = useState(false);
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['account', 'overview'], queryFn: () => api.get<Overview>('/account/overview') });

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('bienvenue') === '1') setWelcome(true);
  }, []);

  if (isError) return <ErrorState onRetry={() => refetch()} />;

  const shortcuts = [
    { href: '/compte/commandes', icon: Package, label: t('Mes commandes', 'My orders') },
    { href: '/compte/rendez-vous', icon: Calendar, label: t('Mes rendez-vous', 'My appointments') },
    { href: '/compte/favoris', icon: Heart, label: t('Mes favoris', 'Favourites') },
    { href: '/compte/adresses', icon: MapPin, label: t('Mes adresses', 'Addresses') },
  ];

  return (
    <div className="space-y-6">
      {welcome && (
        <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="card-soft flex items-center gap-4 p-5">
          <PartyPopper className="h-8 w-8 shrink-0 text-primary" />
          <div>
            <p className="font-semibold">{t('Bienvenue ! Votre compte est créé.', 'Welcome! Your account is ready.')}</p>
            <p className="text-sm text-muted">{t("Un e-mail de confirmation vient de vous être envoyé.", 'A confirmation email has just been sent.')}</p>
          </div>
        </motion.div>
      )}

      {/* Bandeau d'accueil */}
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="relative overflow-hidden rounded-[var(--r-card)] bg-primary p-6 text-on-primary sm:p-8">
        <motion.div className="absolute -right-10 -top-10 h-48 w-48 rounded-full bg-white/10" animate={{ scale: [1, 1.15, 1] }} transition={{ duration: 8, repeat: Infinity }} />
        <div className="relative flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="text-sm opacity-80">{t('Votre espace', 'Your space')}</p>
            {isLoading ? <Skeleton className="mt-2 h-9 w-56 bg-white/20" /> : <h1 className="mt-1 text-3xl font-semibold sm:text-4xl">{t('Bonjour', 'Hello')} {data?.user.firstName ?? ''} ✨</h1>}
            <p className="mt-2 max-w-md text-sm opacity-85">{t('Retrouvez vos commandes, vos rendez-vous et vos informations en un coup d’œil.', 'Find your orders, appointments and details at a glance.')}</p>
          </div>
          <div className="rounded-2xl bg-white/15 px-5 py-3 backdrop-blur">
            <p className="flex items-center gap-2 text-xs uppercase tracking-wide opacity-80">
              <Gift className="h-3.5 w-3.5" />
              {t('Points fidélité', 'Loyalty points')}
            </p>
            <p className="text-3xl font-semibold">{data?.user.loyaltyPoints ?? 0}</p>
          </div>
        </div>
      </motion.div>

      {/* Raccourcis */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {shortcuts.map((s, i) => (
          <motion.div key={s.href} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 * i }}>
            <Link href={s.href} className="card card-hover flex h-full flex-col items-center gap-2 p-4 text-center">
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-primary/12 text-primary">
                <s.icon className="h-6 w-6" />
              </span>
              <span className="text-sm font-medium">{s.label}</span>
            </Link>
          </motion.div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Prochain rendez-vous */}
        <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }} className="card p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <Calendar className="h-5 w-5 text-primary" />
              {t('Prochain rendez-vous', 'Next appointment')}
            </h2>
            <Link href="/compte/rendez-vous" className="text-sm text-primary hover:underline">
              {t('Tout voir', 'See all')}
            </Link>
          </div>
          {isLoading ? (
            <Skeleton className="h-24" />
          ) : data?.nextAppointment ? (
            <Link href={`/compte/rendez-vous/${data.nextAppointment.id}`} className="card-soft card-hover block p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">{L(data.nextAppointment.service.name)}</p>
                  <p className="mt-1 text-sm text-muted">{dateTime(data.nextAppointment.startAt)}</p>
                </div>
                <Badge tone={appointmentStatusMeta(data.nextAppointment.status, t).tone}>{appointmentStatusMeta(data.nextAppointment.status, t).label}</Badge>
              </div>
            </Link>
          ) : (
            <div className="rounded-2xl border border-dashed border-line p-6 text-center text-sm text-muted">
              <Sparkles className="mx-auto mb-2 h-6 w-6 text-primary" />
              {t("Aucun rendez-vous à venir.", 'No upcoming appointment.')}
            </div>
          )}
        </motion.section>

        {/* Dernières commandes */}
        <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} className="card p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <Package className="h-5 w-5 text-primary" />
              {t('Dernières commandes', 'Latest orders')}
            </h2>
            <Link href="/compte/commandes" className="text-sm text-primary hover:underline">
              {t('Tout voir', 'See all')}
            </Link>
          </div>
          {isLoading ? (
            <Skeleton className="h-24" />
          ) : data?.lastOrders.length ? (
            <ul className="space-y-2">
              {data.lastOrders.map((o) => {
                const meta = orderStatusMeta(o.status, t);
                return (
                  <li key={o.id}>
                    <Link href={`/compte/commandes/${o.id}`} className="flex items-center justify-between gap-3 rounded-2xl border border-line px-4 py-3 transition hover:border-primary/40 hover:bg-soft/50">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{o.number}</p>
                        <p className="text-xs text-muted">{date(o.createdAt)}</p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className="text-sm font-semibold">{money(o.totalCents)}</span>
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="rounded-2xl border border-dashed border-line p-6 text-center text-sm text-muted">{t("Vous n'avez pas encore passé de commande.", "You haven't placed any order yet.")}</div>
          )}
        </motion.section>
      </div>

      {!!data?.unreadNotifications && (
        <Link href="/compte/notifications" className={cx('card card-hover flex items-center gap-4 p-4')}>
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-primary/12 text-primary">
            <Bell className="h-5 w-5" />
          </span>
          <span className="flex-1 text-sm">
            {t(`Vous avez ${data.unreadNotifications} notification(s) non lue(s).`, `You have ${data.unreadNotifications} unread notification(s).`)}
          </span>
          <ArrowRight className="h-4 w-4 text-muted" />
        </Link>
      )}
    </div>
  );
}
