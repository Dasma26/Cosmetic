'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { ArrowRight, Bell, Calendar, CalendarHeart, Gift, Heart, MapPin, Package, PartyPopper, Sparkles, Store } from 'lucide-react';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { orderStatusMeta, appointmentStatusMeta } from '@/lib/status';
import type { AppointmentStatus, Localized, OrderStatus, Paged, ProductCard } from '@/lib/types';
import type { PublicService } from '@/lib/shop-types';
import { useSite } from '@/lib/theme';
import { ProductCardView } from '@/components/site/product-card';
import { ServiceCard } from '@/components/site/parts';
import { Badge, ErrorState, Skeleton } from '@/components/ui/feedback';
import { cx } from '@/lib/format';
import { PasskeyNudge } from '@/components/shared/security-panels';

interface Overview {
  user: { firstName: string | null; lastName: string | null; email: string; loyaltyPoints: number; memberSince: string };
  nextAppointment: { id: string; number: string; startAt: string; status: AppointmentStatus; service: { name: Localized; slug: string } } | null;
  lastOrders: { id: string; number: string; status: OrderStatus; totalCents: number; createdAt: string }[];
  ordersCount: number;
  unreadNotifications: number;
}

/** Titre de section façon site public : titre en Playfair + lien à droite */
function SectionHead({ icon: Icon, title, href, linkLabel }: { icon: typeof Package; title: string; href?: string; linkLabel?: string }) {
  return (
    <div className="mb-2.5 flex items-center justify-between gap-3 sm:mb-4">
      <h2 className="flex items-center gap-2 font-heading text-[1.1rem] font-semibold leading-tight sm:text-2xl">
        <Icon className="h-4 w-4 text-primary sm:h-5 sm:w-5" />
        {title}
      </h2>
      {href && (
        <Link href={href} className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary hover:underline sm:text-sm">
          {linkLabel}
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      )}
    </div>
  );
}

export function AccountHomeView() {
  const { t, L, money, date, dateTime, locale } = useI18n();
  const site = useSite();
  const shopOn = site?.tenant.modules.shop !== false;
  const bookingOn = site?.tenant.modules.booking !== false;
  const [welcome, setWelcome] = useState(false);
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['account', 'overview'], queryFn: () => api.get<Overview>('/account/overview') });
  const products = useQuery({
    queryKey: ['account-products', locale],
    queryFn: () => api.get<Paged<ProductCard>>('/catalog/products', { page: 1, pageSize: 8, sort: 'position' }),
    enabled: shopOn,
    staleTime: 2 * 60_000,
  });
  const services = useQuery({ queryKey: ['public-services', locale], queryFn: () => api.get<PublicService[]>('/booking/services'), enabled: bookingOn, staleTime: 2 * 60_000 });

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('bienvenue') === '1') setWelcome(true);
  }, []);

  if (isError) return <ErrorState onRetry={() => refetch()} />;

  const shortcuts = [
    { href: '/compte/commandes', icon: Package, label: t('Commandes', 'Orders') },
    { href: '/compte/rendez-vous', icon: Calendar, label: t('Rendez-vous', 'Bookings') },
    { href: '/compte/favoris', icon: Heart, label: t('Favoris', 'Favourites') },
    { href: '/compte/adresses', icon: MapPin, label: t('Adresses', 'Addresses') },
  ];
  const productList = products.data?.items ?? [];
  const serviceList = (services.data ?? []).slice(0, 6);
  const btn = '!px-4 !py-2.5 text-[0.78rem] uppercase tracking-wide sm:!px-6 sm:!py-3 sm:text-sm';

  return (
    <div className="space-y-5 sm:space-y-8">
      {welcome && (
        <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="card-soft flex items-center gap-3 p-4">
          <PartyPopper className="h-7 w-7 shrink-0 text-primary" />
          <div>
            <p className="text-sm font-semibold">{t('Bienvenue ! Votre compte est créé.', 'Welcome! Your account is ready.')}</p>
            <p className="text-xs text-muted">{t("Un e-mail de confirmation vient de vous être envoyé.", 'A confirmation email has just been sent.')}</p>
          </div>
        </motion.div>
      )}

      <PasskeyNudge />

      {/* Bandeau d'accueil : même ambiance que le site public, texte toujours lisible */}
      <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="relative overflow-hidden rounded-[var(--r-card)] border border-line bg-gradient-to-br from-soft via-surface to-canvas p-4 sm:p-8">
        <motion.div aria-hidden className="pointer-events-none absolute -right-16 -top-16 h-52 w-52 rounded-full bg-primary/15 blur-2xl" animate={{ x: [0, -16, 0], y: [0, 12, 0] }} transition={{ duration: 12, repeat: Infinity }} />
        <div className="relative flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[0.7rem] font-semibold uppercase tracking-[0.22em] text-primary sm:text-xs">{t('Votre espace', 'Your space')}</p>
            {isLoading ? <Skeleton className="mt-2 h-8 w-48" /> : <h1 className="mt-1 break-words font-heading text-[1.7rem] font-semibold leading-[1.1] sm:text-5xl">{t('Bonjour', 'Hello')} {data?.user.firstName ?? ''} ✨</h1>}
            <span aria-hidden className="my-2 block h-0.5 w-12 rounded-full bg-primary sm:my-3 sm:w-20" />
            <p className="max-w-md text-[0.85rem] leading-snug text-muted sm:text-base">{t('Retrouvez vos commandes, vos rendez-vous et toute la gamme Dasma.', 'Find your orders, appointments and the whole Dasma range.')}</p>
          </div>
          <div className="shrink-0 rounded-2xl bg-primary px-3 py-2 text-center text-on-primary shadow-md sm:px-5 sm:py-3">
            <Gift className="mx-auto h-4 w-4 sm:h-5 sm:w-5" />
            <p className="mt-0.5 text-[0.6rem] font-semibold uppercase leading-tight tracking-wide opacity-90 sm:text-xs">{t('Points', 'Points')}</p>
            <p className="text-xl font-semibold leading-none sm:text-3xl">{data?.user.loyaltyPoints ?? 0}</p>
          </div>
        </div>
        <div className="relative mt-3 flex flex-wrap gap-2 sm:mt-5 sm:gap-3">
          {bookingOn && (
            <Link href="/rendez-vous" className={cx('btn btn-primary', btn)}>
              <CalendarHeart className="h-4 w-4" />
              {t('Prendre rendez-vous', 'Book')}
            </Link>
          )}
          {shopOn && (
            <Link href="/boutique" className={cx('btn btn-outline', btn)}>
              <Store className="h-4 w-4" />
              {t('Boutique', 'Shop')}
            </Link>
          )}
        </div>
      </motion.section>

      {/* Raccourcis : une seule ligne */}
      <div className="grid grid-cols-4 gap-2 sm:gap-3">
        {shortcuts.map((s, i) => (
          <motion.div key={s.href} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.04 * i }}>
            <Link href={s.href} className="card card-hover flex h-full flex-col items-center gap-1.5 px-1 py-2.5 text-center sm:gap-2 sm:py-4">
              <span className="grid h-9 w-9 place-items-center rounded-full bg-primary text-on-primary sm:h-12 sm:w-12">
                <s.icon className="h-4 w-4 sm:h-5 sm:w-5" />
              </span>
              <span className="text-[0.68rem] font-semibold leading-tight sm:text-sm">{s.label}</span>
            </Link>
          </motion.div>
        ))}
      </div>

      <div className="grid gap-4 sm:gap-6 lg:grid-cols-2">
        {/* Prochain rendez-vous */}
        <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="card p-3.5 sm:p-5">
          <SectionHead icon={Calendar} title={t('Prochain rendez-vous', 'Next appointment')} href="/compte/rendez-vous" linkLabel={t('Tout voir', 'See all')} />
          {isLoading ? (
            <Skeleton className="h-16" />
          ) : data?.nextAppointment ? (
            <Link href={`/compte/rendez-vous/${data.nextAppointment.id}`} className="card-soft card-hover block p-3 sm:p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold sm:text-base">{L(data.nextAppointment.service.name)}</p>
                  <p className="mt-0.5 text-xs text-muted sm:text-sm">{dateTime(data.nextAppointment.startAt)}</p>
                </div>
                <Badge tone={appointmentStatusMeta(data.nextAppointment.status, t).tone}>{appointmentStatusMeta(data.nextAppointment.status, t).label}</Badge>
              </div>
            </Link>
          ) : (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-dashed border-line p-3 text-xs text-muted sm:text-sm">
              <span className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 shrink-0 text-primary" />
                {t('Aucun rendez-vous à venir.', 'No upcoming appointment.')}
              </span>
              {bookingOn && (
                <Link href="/rendez-vous" className="shrink-0 font-semibold text-primary hover:underline">
                  {t('Réserver', 'Book')}
                </Link>
              )}
            </div>
          )}
        </motion.section>

        {/* Dernières commandes */}
        <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.14 }} className="card p-3.5 sm:p-5">
          <SectionHead icon={Package} title={t('Dernières commandes', 'Latest orders')} href="/compte/commandes" linkLabel={t('Tout voir', 'See all')} />
          {isLoading ? (
            <Skeleton className="h-16" />
          ) : data?.lastOrders.length ? (
            <ul className="space-y-1.5">
              {data.lastOrders.slice(0, 3).map((o) => {
                const meta = orderStatusMeta(o.status, t);
                return (
                  <li key={o.id}>
                    <Link href={`/compte/commandes/${o.id}`} className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2 transition hover:border-primary/40 hover:bg-soft/50">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{o.number}</p>
                        <p className="text-[0.7rem] text-muted">{date(o.createdAt)}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="text-sm font-semibold">{money(o.totalCents)}</span>
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-dashed border-line p-3 text-xs text-muted sm:text-sm">
              <span>{t("Vous n'avez pas encore passé de commande.", "You haven't placed any order yet.")}</span>
              {shopOn && (
                <Link href="/boutique" className="shrink-0 font-semibold text-primary hover:underline">
                  {t('Commander', 'Order')}
                </Link>
              )}
            </div>
          )}
        </motion.section>
      </div>

      {!!data?.unreadNotifications && (
        <Link href="/compte/notifications" className="card card-hover flex items-center gap-3 p-3">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-primary text-on-primary">
            <Bell className="h-4 w-4" />
          </span>
          <span className="flex-1 text-sm">{t(`Vous avez ${data.unreadNotifications} notification(s) non lue(s).`, `You have ${data.unreadNotifications} unread notification(s).`)}</span>
          <ArrowRight className="h-4 w-4 text-muted" />
        </Link>
      )}

      {/* Tous les produits Dasma */}
      {shopOn && (products.isLoading || productList.length > 0) && (
        <section>
          <SectionHead icon={Store} title={t('Nos produits', 'Our products')} href="/boutique" linkLabel={t('Toute la boutique', 'Whole shop')} />
          {products.isLoading ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="aspect-[4/5]" />
              ))}
            </div>
          ) : (
            <div className="-mx-4 grid snap-x snap-mandatory auto-cols-[calc((100%-0.75rem)/2.25)] grid-flow-col grid-rows-2 gap-3 overflow-x-auto px-4 pb-2 scrollbar-none sm:mx-0 sm:auto-cols-auto sm:grid-flow-row sm:grid-rows-none sm:grid-cols-3 sm:gap-4 sm:overflow-visible sm:px-0 xl:grid-cols-4">
              {productList.map((p, i) => (
                <div key={p.id} className="snap-start [&>article]:h-full">
                  <ProductCardView product={p} index={i} instant compact />
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Toutes les prestations Dasma */}
      {bookingOn && (services.isLoading || serviceList.length > 0) && (
        <section>
          <SectionHead icon={CalendarHeart} title={t('Nos prestations', 'Our services')} href="/rendez-vous" linkLabel={t('Réserver', 'Book')} />
          {services.isLoading ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {[0, 1].map((i) => (
                <Skeleton key={i} className="h-44" />
              ))}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5">
                {serviceList.map((s, i) => (
                  <ServiceCard key={s.id} service={s} index={i} />
                ))}
              </div>
              <div className="mt-3 text-center sm:mt-5">
                <Link href="/rendez-vous" className="btn btn-primary !px-4 !py-2.5 text-sm">
                  <CalendarHeart className="h-4 w-4" />
                  {t('Prendre rendez-vous', 'Book an appointment')}
                </Link>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
