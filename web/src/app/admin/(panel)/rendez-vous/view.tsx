'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { AlertTriangle, CalendarDays, ClipboardList, Globe2, RotateCcw, Store, Wallet } from 'lucide-react';
import { api } from '@/lib/api';
import { useDebounce } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import { appointmentStatusMeta, onSiteMethodLabel } from '@/lib/status';
import { useSite } from '@/lib/theme';
import { todayIn, zonedToDate } from '@/lib/tz';
import type { Appointment, Paged } from '@/lib/types';
import { AppointmentDrawer } from '@/components/admin/appointment-drawer';
import { Button } from '@/components/ui/button';
import { DataTable, type Column } from '@/components/ui/data-table';
import { Badge, EmptyState, ErrorState } from '@/components/ui/feedback';
import { SegmentedControl } from '@/components/ui/form';
import { ExportButtons } from '@/components/ui/export-buttons';
import { FilterBar, FilterSelect, PageHeader, Pagination, StatCard, Tabs } from '@/components/ui/layout-bits';
import { useToast } from '@/components/ui/toast';

type View = 'all' | 'upcoming' | 'to-close' | 'done' | 'cancelled';
type Period = 'month' | 'last-month' | 'year' | 'all';
type Resp = Paged<Appointment> & {
  viewCounts: Record<View, number>;
  totals: { priceCents: number; onlineCents: number; refundedCents: number; onSiteCents: number; collectedCents: number };
};

const VIEWS: View[] = ['all', 'upcoming', 'to-close', 'done', 'cancelled'];

/** Bornes de la période choisie, dans le fuseau de la boutique */
function periodRange(period: Period, tz: string): { from?: string; to?: string } {
  if (period === 'all') return {};
  const { y, m } = todayIn(tz);
  const start = (yy: number, mm: number) => zonedToDate(mm > 12 ? yy + 1 : yy, mm > 12 ? 1 : mm, 1, 0, 0, tz);
  if (period === 'year') return { from: zonedToDate(y, 1, 1, 0, 0, tz).toISOString(), to: new Date(zonedToDate(y + 1, 1, 1, 0, 0, tz).getTime() - 1).toISOString() };
  const [yy, mm] = period === 'month' ? [y, m] : m === 1 ? [y - 1, 12] : [y, m - 1];
  return { from: start(yy, mm).toISOString(), to: new Date(start(yy, mm + 1).getTime() - 1).toISOString() };
}

export function AppointmentsHistoryView() {
  const { t, L, money, date, time } = useI18n();
  const site = useSite();
  const tz = site?.tenant.timezone ?? 'Europe/Paris';
  const router = useRouter();
  const sp = useSearchParams();
  const toast = useToast();
  const initialView = sp.get('view') as View | null;
  const [view, setView] = useState<View>(initialView && VIEWS.includes(initialView) ? initialView : 'all');
  const [period, setPeriod] = useState<Period>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const q = useDebounce(search);

  const range = useMemo(() => periodRange(period, tz), [period, tz]);
  const params = { page, pageSize: 25, view, q: q || undefined, ...range };
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin', 'appointments-history', params],
    queryFn: () => api.get<Resp>('/admin/agenda/history', params),
    placeholderData: (p) => p,
  });

  const counts = data?.viewCounts;
  const totals = data?.totals;
  const labels: Record<View, string> = {
    all: t('Tous', 'All'),
    upcoming: t('À venir', 'Upcoming'),
    'to-close': t('À clôturer', 'To close'),
    done: t('Réalisés & absences', 'Done & no-shows'),
    cancelled: t('Annulés', 'Cancelled'),
  };

  const columns: Column<Appointment>[] = [
    {
      key: 'date',
      header: t('Date', 'Date'),
      primary: true,
      cell: (a) => (
        <span className="block">
          <span className="block font-semibold capitalize">{date(a.startAt, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: tz })}</span>
          <span className="block text-xs text-muted">{time(a.startAt)} · {a.number}</span>
        </span>
      ),
    },
    {
      key: 'customer',
      header: t('Cliente', 'Customer'),
      noLabel: true,
      cell: (a) => (
        <span className="block min-w-0">
          <span className="block truncate">{a.customerName}</span>
          <span className="block truncate text-xs text-muted">{a.customerPhone || a.customerEmail}</span>
        </span>
      ),
    },
    { key: 'service', header: t('Prestation', 'Service'), hideOnMobile: true, cell: (a) => <span className="line-clamp-2">{L(a.service.name)}</span> },
    { key: 'status', header: t('Statut', 'Status'), corner: true, cell: (a) => { const m = appointmentStatusMeta(a.status, t); return <Badge tone={m.tone} dot>{m.label}</Badge>; } },
    {
      key: 'collected',
      header: t('Encaissé', 'Collected'),
      align: 'right',
      highlight: true,
      cell: (a) => (
        <span className="block text-right">
          <span className="block font-semibold">{money(a.collectedCents ?? 0)}<span className="font-normal text-muted"> / {money(a.priceCents)}</span></span>
          <span className="block text-xs text-muted">
            {a.depositPaidCents - a.depositRefundedCents > 0 && `${t('en ligne', 'online')} ${money(a.depositPaidCents - a.depositRefundedCents)}`}
            {a.depositPaidCents - a.depositRefundedCents > 0 && !!a.onSitePaidCents && ' · '}
            {!!a.onSitePaidCents && `${onSiteMethodLabel(a.onSiteMethod, t).toLowerCase()} ${money(a.onSitePaidCents)}`}
          </span>
        </span>
      ),
    },
    {
      key: 'balance',
      header: t('Reste', 'Balance'),
      align: 'right',
      hideOnMobile: true,
      cell: (a) => (a.status === 'CANCELLED' || a.status === 'NO_SHOW' ? <span className="text-muted">—</span> : <span className={a.balanceCents > 0 ? 'font-medium text-warn' : 'text-muted'}>{money(a.balanceCents)}</span>),
    },
  ];

  return (
    <>
      <PageHeader
        title={t('Historique des rendez-vous', 'Appointment history')}
        description={t('Tous les rendez-vous, passés et à venir, avec ce qui a été encaissé en ligne et au salon.', 'Every appointment, past and upcoming, with what was collected online and on site.')}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/agenda"><Button variant="outline" size="sm" icon={CalendarDays}>{t('Agenda', 'Agenda')}</Button></Link>
            <ExportButtons path="/admin/agenda/history/export.csv" filename="rendez-vous" query={{ view, q: q || undefined, ...range }} />
          </div>
        }
      />

      {/* Totaux encaissés sur la sélection */}
      <div className="mb-4 grid grid-cols-2 gap-2 sm:mb-5 sm:gap-3 xl:grid-cols-4">
        <StatCard label={t('Total encaissé', 'Total collected')} value={totals?.collectedCents ?? 0} format={(n) => money(n)} icon={Wallet} tone="ok" hint={t(`sur ${money(totals?.priceCents ?? 0)} de prestations`, `of ${money(totals?.priceCents ?? 0)} booked`)} delay={0} />
        <StatCard label={t('Payé en ligne', 'Paid online')} value={totals?.onlineCents ?? 0} format={(n) => money(n)} icon={Globe2} hint={t('Acomptes et paiements Stripe, nets', 'Stripe deposits & payments, net')} delay={0.05} />
        <StatCard label={t('Encaissé au salon', 'Collected on site')} value={totals?.onSiteCents ?? 0} format={(n) => money(n)} icon={Store} hint={t('Saisi en clôturant la prestation', 'Entered when closing the service')} delay={0.1} />
        <StatCard label={t('Remboursé', 'Refunded')} value={totals?.refundedCents ?? 0} format={(n) => money(n)} icon={RotateCcw} tone="warn" delay={0.15} />
      </div>

      <Tabs
        value={view}
        onChange={(k) => { setView(k); setPage(1); }}
        tabs={VIEWS.map((v) => ({ key: v, label: labels[v], count: counts?.[v], ...(v === 'to-close' ? { icon: AlertTriangle } : {}) }))}
      />

      {view === 'to-close' && !!counts?.['to-close'] && (
        <motion.p initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className="mt-4 rounded-2xl bg-warn/12 p-3 text-sm">
          {t(
            "Ces rendez-vous sont passés mais n'ont pas été clôturés. Ouvrez-les et cliquez sur « Réalisé » (en indiquant ce qui a été encaissé au salon) ou « Absente » : sinon, leur encaissement au salon ne compte pas dans le chiffre d'affaires.",
            'These appointments are past but were never closed. Open them and click “Completed” (with what was collected on site) or “No-show”; otherwise on-site payments are missing from revenue.',
          )}
        </motion.p>
      )}

      <FilterBar search={search} onSearch={(v) => { setSearch(v); setPage(1); }} placeholder={t('Nom, e-mail, tél., n° RDV…', 'Name, email, phone, no.…')}>
        {/* Période : liste compacte sur mobile, boutons segmentés dès la tablette */}
        <FilterSelect className="max-w-[7.25rem] md:hidden" value={period} onChange={(e) => { setPeriod(e.target.value as typeof period); setPage(1); }} aria-label={t('Période', 'Period')}>
          <option value="month">{t('Ce mois', 'This month')}</option>
          <option value="last-month">{t('Mois dernier', 'Last month')}</option>
          <option value="year">{t('Cette année', 'This year')}</option>
          <option value="all">{t('Tout', 'All')}</option>
        </FilterSelect>
        <div className="hidden shrink-0 md:block">
          <SegmentedControl
            className="shrink-0"
            value={period}
            onChange={(v) => { setPeriod(v); setPage(1); }}
            options={[
              { value: 'month', label: t('Ce mois', 'This month') },
              { value: 'last-month', label: t('Mois dernier', 'Last month') },
              { value: 'year', label: t('Cette année', 'This year') },
              { value: 'all', label: t('Tout', 'All') },
            ]}
          />
        </div>
      </FilterBar>

      {isError ? (
        <ErrorState onRetry={() => refetch()} />
      ) : (
        <>
          <DataTable
            columns={columns}
            rows={data?.items}
            rowKey={(a) => a.id}
            loading={isLoading}
            onRowClick={(a) => setOpenId(a.id)}
            empty={<div className="card"><EmptyState icon={ClipboardList} title={t('Aucun rendez-vous', 'No appointments')} text={view === 'to-close' ? t('Tout est à jour : chaque rendez-vous passé est clôturé.', 'All caught up: every past appointment is closed.') : t('Aucun rendez-vous ne correspond à ces filtres.', 'No appointment matches these filters.')} /></div>}
          />
          {data && <Pagination page={data.page} pageCount={data.pageCount} total={data.total} onPage={setPage} />}
        </>
      )}

      <AppointmentDrawer id={openId} onClose={() => { setOpenId(null); if (sp.get('view')) router.replace('/admin/rendez-vous'); }} />
    </>
  );
}
