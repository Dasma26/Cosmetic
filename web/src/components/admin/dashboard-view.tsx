'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { AlertTriangle, CalendarCheck, CalendarClock, CalendarDays, MessageSquare, Package, PackageOpen, RotateCcw, ShoppingBag, Star, UserPlus, Wallet, Handshake } from 'lucide-react';
import { api } from '@/lib/api';
import { cx } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { appointmentStatusMeta, orderStatusMeta } from '@/lib/status';
import type { Appointment, Localized } from '@/lib/types';
import { AreaChart, BarList } from '@/components/charts/charts';
import { Badge, EmptyState, ErrorState, Skeleton } from '@/components/ui/feedback';
import { SegmentedControl } from '@/components/ui/form';
import { PageHeader, Section, StatCard } from '@/components/ui/layout-bits';
import { PasskeyNudge } from '@/components/shared/security-panels';

type Range = '7d' | '30d' | '90d' | '12m';

interface Dashboard {
  range: Range;
  kpis: {
    revenueCents: number;
    revenueChangePct: number | null;
    shopRevenueCents?: number;
    orders: number;
    ordersChangePct: number | null;
    averageBasketCents: number;
    appointments: number;
    appointmentsChangePct: number | null;
    appointmentRevenueCents: number;
    newCustomers: number;
    newCustomersChangePct: number | null;
    newSubscribers: number;
  };
  series: { date: string; revenueCents: number; shopCents?: number; appointmentCents?: number; orders: number; appointments: number }[];
  period: { unit: 'day' | 'month' };
  topProducts: { productId: string; name: Localized; slug: string | null; quantity: number; revenueCents: number }[];
  today: { appointments: Appointment[]; nextAppointments: Appointment[]; ordersCount: number; revenueCents: number };
  toProcess: {
    ordersToShip: number;
    returnRequests: number;
    appointmentsToApprove: number;
    appointmentsToClose?: number;
    reviewsToModerate: number;
    unreadMessages: number;
    resellerRequests?: number;
    lowStock: { variantId: string; productId: string; sku: string; stock: number; threshold: number; name: Localized; variantName: Localized | null; outOfStock: boolean }[];
  };
}

interface FeedItem {
  type: 'order' | 'appointment';
  id: string;
  title: string;
  subtitle: string;
  status: string;
  amountCents: number;
  at: string;
}

export function DashboardView() {
  const { t, L, money, date, time, dateTime } = useI18n();
  const { can, user } = useAuth();
  const [range, setRange] = useState<Range>('30d');
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['admin', 'dashboard', range], queryFn: () => api.get<Dashboard>('/admin/dashboard', { range }), placeholderData: (p) => p });
  const feed = useQuery({ queryKey: ['admin', 'activity'], queryFn: () => api.get<FeedItem[]>('/admin/dashboard/activity'), refetchInterval: 90_000 });

  const hour = new Date().getHours();
  const greeting = hour < 6 ? t('Bonne nuit', 'Good night') : hour < 18 ? t('Bonjour', 'Hello') : t('Bonsoir', 'Good evening');
  const unit = data?.period.unit ?? 'day';
  const label = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString(undefined, unit === 'month' ? { month: 'short' } : { day: 'numeric', month: 'short' });

  const todo = data?.toProcess;
  const todoCards = [
    { key: 'ship', show: can('orders'), n: todo?.ordersToShip ?? 0, label: t('Commandes à expédier', 'Orders to ship'), icon: PackageOpen, href: '/admin/commandes?view=to-ship', tone: 'text-primary bg-primary/12' },
    { key: 'ret', show: can('orders'), n: todo?.returnRequests ?? 0, label: t('Demandes de retour', 'Return requests'), icon: RotateCcw, href: '/admin/commandes', tone: 'text-warn bg-warn/14' },
    { key: 'rdv', show: can('agenda'), n: todo?.appointmentsToApprove ?? 0, label: t('Rendez-vous à valider', 'Appointments to approve'), icon: CalendarClock, href: '/admin/agenda', tone: 'text-primary bg-primary/12' },
    { key: 'close', show: can('agenda') && (todo?.appointmentsToClose ?? 0) > 0, n: todo?.appointmentsToClose ?? 0, label: t('RDV passés à clôturer', 'Past appointments to close'), icon: CalendarCheck, href: '/admin/rendez-vous?view=to-close', tone: 'text-warn bg-warn/14' },
    { key: 'rev', show: can('catalog'), n: todo?.reviewsToModerate ?? 0, label: t('Avis à modérer', 'Reviews to moderate'), icon: Star, href: '/admin/avis', tone: 'text-warn bg-warn/14' },
    { key: 'resellers', show: can('customers') && (todo?.resellerRequests ?? 0) > 0, n: todo?.resellerRequests ?? 0, label: t('Demandes revendeurs', 'Reseller applications'), icon: Handshake, href: '/admin/revendeurs', tone: 'text-warn bg-warn/14' },
    { key: 'msg', show: can('customers'), n: todo?.unreadMessages ?? 0, label: t('Messages non lus', 'Unread messages'), icon: MessageSquare, href: '/admin/messages', tone: 'text-primary bg-primary/12' },
  ].filter((c) => c.show);

  return (
    <>
      <PageHeader
        eyebrow={date(new Date(), { weekday: 'long', day: 'numeric', month: 'long' })}
        title={`${greeting}${user?.firstName ? `, ${user.firstName}` : ''}`}
        description={t("Voici l'activité de votre boutique et de votre agenda.", 'Here is how your shop and your agenda are doing.')}
        actions={
          <SegmentedControl
            value={range}
            onChange={(v) => setRange(v)}
            options={[
              { value: '7d', label: t('7 j', '7 d') },
              { value: '30d', label: t('30 j', '30 d') },
              { value: '90d', label: t('90 j', '90 d') },
              { value: '12m', label: t('12 mois', '12 mo') },
            ]}
          />
        }
      />

      {isError ? (
        <ErrorState onRetry={() => refetch()} />
      ) : (
        <div className="space-y-6">
          <PasskeyNudge />
          {/* À traiter */}
          {todoCards.length > 0 && (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
              {todoCards.map((c, i) => (
                <motion.div key={c.key} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
                  <Link href={c.href} className={cx('card card-hover flex h-full flex-col gap-3 p-4', c.n > 0 && 'ring-1 ring-primary/25')}>
                    <span className={cx('grid h-10 w-10 place-items-center rounded-2xl', c.tone)}>
                      <c.icon className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="text-3xl font-semibold leading-none">{isLoading ? '–' : c.n}</p>
                      <p className="mt-1.5 text-xs text-muted sm:text-sm">{c.label}</p>
                    </div>
                  </Link>
                </motion.div>
              ))}
            </div>
          )}

          {/* Chiffres clés */}
          {can('reports') && (
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              {isLoading && !data ? (
                Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-36" />)
              ) : data ? (
                <>
                  <StatCard label={t("Chiffre d'affaires", 'Revenue')} value={data.kpis.revenueCents} format={(n) => money(n)} change={data.kpis.revenueChangePct} icon={Wallet} hint={`${t('Boutique', 'Shop')} ${money(data.kpis.shopRevenueCents ?? data.kpis.revenueCents)} · ${t('RDV', 'Appts')} ${money(data.kpis.appointmentRevenueCents)}`} delay={0} />
                  <StatCard label={t('Commandes', 'Orders')} value={data.kpis.orders} change={data.kpis.ordersChangePct} icon={ShoppingBag} hint={`${t('Panier moyen', 'Avg. basket')} ${money(data.kpis.averageBasketCents)}`} delay={0.05} />
                  <StatCard label={t('Rendez-vous', 'Appointments')} value={data.kpis.appointments} change={data.kpis.appointmentsChangePct} icon={CalendarDays} hint={`${money(data.kpis.appointmentRevenueCents)} ${t('encaissés', 'collected')}`} href="/admin/rendez-vous" delay={0.1} />
                  <StatCard label={t('Nouvelles clientes', 'New customers')} value={data.kpis.newCustomers} change={data.kpis.newCustomersChangePct} icon={UserPlus} hint={`+${data.kpis.newSubscribers} ${t('inscrites newsletter', 'newsletter')}`} delay={0.15} />
                </>
              ) : null}
            </div>
          )}

          <div className="grid gap-6 xl:grid-cols-3">
            {can('reports') && (
              <Section className="xl:col-span-2" title={t("Chiffre d'affaires", 'Revenue')} description={t('Ventes payées, remboursements déduits', 'Paid sales, minus refunds')}>
                {data ? <AreaChart data={data.series.map((s) => ({ label: label(s.date), value: s.revenueCents, tooltip: `${label(s.date)} · ${t('boutique', 'shop')} ${money(s.shopCents ?? s.revenueCents)} (${s.orders} ${t('cde', 'ord.')}) · ${t('RDV', 'appts')} ${money(s.appointmentCents ?? 0)}` }))} format={(n) => money(n)} /> : <Skeleton className="h-56" />}
              </Section>
            )}
            {can('reports') && (
              <Section title={t('Meilleurs produits', 'Top products')}>
                {!data ? (
                  <Skeleton className="h-48" />
                ) : data.topProducts.length ? (
                  <BarList items={data.topProducts.map((p) => ({ key: p.productId, label: L(p.name), value: p.revenueCents, sub: `${p.quantity} ${t('vendu(s)', 'sold')}` }))} format={(n) => money(n)} />
                ) : (
                  <EmptyState icon={Package} title={t('Pas encore de ventes', 'No sales yet')} />
                )}
              </Section>
            )}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {can('agenda') && (
              <Section title={t("Rendez-vous d'aujourd'hui", "Today's appointments")} actions={<Link href="/admin/agenda" className="text-sm text-primary hover:underline">{t("Ouvrir l'agenda", 'Open agenda')}</Link>}>
                {!data ? (
                  <Skeleton className="h-32" />
                ) : data.today.appointments.length ? (
                  <ul className="space-y-2">
                    {data.today.appointments.map((a) => {
                      const m = appointmentStatusMeta(a.status, t);
                      return (
                        <li key={a.id}>
                          <Link href={`/admin/agenda?open=${a.id}`} className="flex items-center gap-3 rounded-2xl p-3 transition hover:bg-soft/70">
                            <span className="grid w-16 shrink-0 place-items-center rounded-xl bg-primary/12 py-1.5 text-sm font-semibold text-primary">{time(a.startAt)}</span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-medium">{L(a.service.name)}</span>
                              <span className="block truncate text-xs text-muted">{a.customerName} · {a.durationMinutes} min</span>
                            </span>
                            <Badge tone={m.tone}>{m.label}</Badge>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                ) : data.today.nextAppointments.length ? (
                  <div>
                    <p className="mb-2 text-sm text-muted">{t("Rien aujourd'hui. Prochains rendez-vous :", 'Nothing today. Up next:')}</p>
                    <ul className="space-y-2">
                      {data.today.nextAppointments.map((a) => (
                        <li key={a.id} className="flex items-center justify-between gap-3 rounded-2xl bg-soft/50 px-3 py-2 text-sm">
                          <span className="truncate">{L(a.service.name)} · {a.customerName}</span>
                          <span className="shrink-0 text-muted">{dateTime(a.startAt)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <EmptyState icon={CalendarDays} title={t('Journée libre', 'Free day')} text={t('Aucun rendez-vous prévu.', 'No appointments scheduled.')} />
                )}
              </Section>
            )}

            {can('catalog') && (
              <Section title={t('Stock faible', 'Low stock')} actions={<Link href="/admin/produits" className="text-sm text-primary hover:underline">{t('Produits', 'Products')}</Link>}>
                {!data ? (
                  <Skeleton className="h-32" />
                ) : data.toProcess.lowStock.length ? (
                  <ul className="space-y-2">
                    {data.toProcess.lowStock.map((s) => (
                      <li key={s.variantId}>
                        <Link href={`/admin/produits/${s.productId}`} className="flex items-center gap-3 rounded-2xl p-3 transition hover:bg-soft/70">
                          <AlertTriangle className={cx('h-5 w-5 shrink-0', s.outOfStock ? 'text-bad' : 'text-warn')} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">{L(s.name)}</span>
                            <span className="block truncate text-xs text-muted">{s.variantName ? `${L(s.variantName)} · ` : ''}{s.sku}</span>
                          </span>
                          <Badge tone={s.outOfStock ? 'danger' : 'warning'}>{s.outOfStock ? t('Rupture', 'Out of stock') : `${s.stock} ${t('restant(s)', 'left')}`}</Badge>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState icon={Package} title={t('Stocks en bonne santé', 'Stock is healthy')} text={t('Aucun produit sous son seuil.', 'No product is below its threshold.')} />
                )}
              </Section>
            )}
          </div>

          <Section title={t('Activité récente', 'Recent activity')}>
            {feed.isLoading ? (
              <Skeleton className="h-40" />
            ) : feed.data?.length ? (
              <ul className="divide-y divide-line/70">
                {feed.data.map((f) => {
                  const m = f.type === 'order' ? orderStatusMeta(f.status, t) : appointmentStatusMeta(f.status, t);
                  return (
                    <li key={`${f.type}-${f.id}`}>
                      <Link href={f.type === 'order' ? `/admin/commandes/${f.id}` : `/admin/agenda?open=${f.id}`} className="flex items-center gap-3 py-3 transition hover:opacity-80">
                        <span className={cx('grid h-10 w-10 shrink-0 place-items-center rounded-2xl', f.type === 'order' ? 'bg-primary/12 text-primary' : 'bg-ok/12 text-ok')}>{f.type === 'order' ? <ShoppingBag className="h-5 w-5" /> : <CalendarDays className="h-5 w-5" />}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{f.title}</span>
                          <span className="block truncate text-xs text-muted">{f.subtitle} · {dateTime(f.at)}</span>
                        </span>
                        <span className="hidden text-sm font-medium sm:block">{money(f.amountCents)}</span>
                        <Badge tone={m.tone}>{m.label}</Badge>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState title={t('Rien à signaler', 'Nothing to report')} />
            )}
          </Section>
        </div>
      )}
    </>
  );
}
