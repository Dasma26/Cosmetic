'use client';

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { Download, PackageCheck, ShoppingBag, Truck } from 'lucide-react';
import { api, downloadFile, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useDebounce } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import { orderStatusMeta, paymentStatusMeta } from '@/lib/status';
import type { OrderListItem, Paged } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { DataTable, type Column } from '@/components/ui/data-table';
import { Badge, EmptyState, ErrorState } from '@/components/ui/feedback';
import { PageHeader, Pagination, SearchInput, Tabs } from '@/components/ui/layout-bits';
import { useToast } from '@/components/ui/toast';

type Resp = Paged<OrderListItem> & { statusCounts: Record<string, number> };
const STATUSES = ['PAID', 'PREPARING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'REFUNDED', 'RETURNED'] as const;

export function OrdersView() {
  const { t, money, dateTime } = useI18n();
  const router = useRouter();
  const sp = useSearchParams();
  const qc = useQueryClient();
  const toast = useToast();
  const { can } = useAuth();
  const [tab, setTab] = useState<string>(sp.get('view') === 'to-ship' ? 'to-ship' : 'all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const q = useDebounce(search);

  const params = { page, pageSize: 20, q: q || undefined, ...(tab === 'to-ship' ? { toShip: true } : tab !== 'all' ? { status: tab } : {}) };
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['admin', 'orders', params], queryFn: () => api.get<Resp>('/admin/orders', params), placeholderData: (p) => p });

  const preparing = useMutation({
    mutationFn: () => api.post('/admin/orders/mark-preparing', { orderIds: [...sel] }),
    onSuccess: () => {
      toast.success(t('Commandes passées en préparation', 'Orders moved to preparing'));
      setSel(new Set());
      qc.invalidateQueries({ queryKey: ['admin'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const counts = data?.statusCounts ?? {};
  const toShipCount = (counts.PAID ?? 0) + (counts.PREPARING ?? 0);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const toggle = (id: string) =>
    setSel((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const columns: Column<OrderListItem>[] = [
    { key: 'sel', header: '', hideOnMobile: true, className: 'w-10', cell: (o) => <input type="checkbox" aria-label={o.number} className="h-4 w-4 accent-[var(--c-primary)]" checked={sel.has(o.id)} onClick={(e) => e.stopPropagation()} onChange={() => toggle(o.id)} /> },
    { key: 'number', header: t('Commande', 'Order'), primary: true, cell: (o) => <span className="font-semibold">{o.number}</span> },
    { key: 'date', header: t('Date', 'Date'), cell: (o) => <span className="text-muted">{dateTime(o.createdAt)}</span> },
    { key: 'customer', header: t('Cliente', 'Customer'), cell: (o) => (<><span className="block">{o.customerName}</span><span className="block text-xs text-muted">{o.city}</span></>) },
    { key: 'status', header: t('Statut', 'Status'), cell: (o) => { const m = orderStatusMeta(o.status, t); return <Badge tone={m.tone} dot>{m.label}</Badge>; } },
    { key: 'pay', header: t('Paiement', 'Payment'), hideOnMobile: true, cell: (o) => { const m = paymentStatusMeta(o.paymentStatus, t); return <Badge tone={m.tone}>{m.label}</Badge>; } },
    { key: 'track', header: t('Suivi', 'Tracking'), cell: (o) => (o.tracking ? <span className="inline-flex items-center gap-1 text-xs text-primary"><Truck className="h-3.5 w-3.5" />{o.tracking.trackingNumber}</span> : <span className="text-xs text-muted">—</span>) },
    { key: 'total', header: t('Total', 'Total'), align: 'right', cell: (o) => <span className="font-semibold">{money(o.totalCents, o.currency)}</span> },
  ];

  return (
    <>
      <PageHeader
        title={t('Commandes', 'Orders')}
        description={t('Préparez, expédiez et suivez chaque commande.', 'Prepare, ship and follow each order.')}
        actions={
          <Button variant="outline" icon={Download} onClick={() => downloadFile('/admin/orders/export.csv', 'commandes.csv', { status: tab !== 'all' && tab !== 'to-ship' ? tab : undefined, toShip: tab === 'to-ship' ? true : undefined, q: q || undefined }).catch((e) => toast.error(errorMessage(e)))}>
            {t('Exporter CSV', 'Export CSV')}
          </Button>
        }
      />
      <Tabs
        value={tab}
        onChange={(k) => { setTab(k); setPage(1); setSel(new Set()); }}
        tabs={[
          { key: 'all', label: t('Toutes', 'All'), count: total },
          ...(can('shipping') ? [{ key: 'to-ship', label: t('À expédier', 'To ship'), count: toShipCount, icon: PackageCheck }] : []),
          ...STATUSES.map((s) => ({ key: s, label: orderStatusMeta(s, t).label, count: counts[s] ?? 0 })),
        ]}
      />
      <div className="my-4 flex flex-wrap items-center gap-3">
        <SearchInput className="w-full sm:max-w-sm" value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder={t('N° de commande, e-mail, nom, suivi…', 'Order no., email, name, tracking…')} />
      </div>

      <AnimatePresence>
        {sel.size > 0 && (
          <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="card-soft mb-4 flex flex-wrap items-center justify-between gap-3 p-3">
            <span className="text-sm font-medium">{sel.size} {t('sélectionnée(s)', 'selected')}</span>
            <div className="flex gap-2">
              <Button variant="ghost" size="sm" onClick={() => setSel(new Set())}>{t('Désélectionner', 'Clear')}</Button>
              <Button size="sm" icon={PackageCheck} loading={preparing.isPending} onClick={() => preparing.mutate()}>{t('Passer en préparation', 'Mark as preparing')}</Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {isError ? (
        <ErrorState onRetry={() => refetch()} />
      ) : (
        <>
          <DataTable
            columns={columns}
            rows={data?.items}
            rowKey={(o) => o.id}
            loading={isLoading}
            selected={sel}
            onRowClick={(o) => router.push(`/admin/commandes/${o.id}`)}
            empty={<div className="card"><EmptyState icon={ShoppingBag} title={t('Aucune commande', 'No orders')} text={t('Les commandes payées apparaîtront ici.', 'Paid orders will show up here.')} /></div>}
          />
          {data && <Pagination page={data.page} pageCount={data.pageCount} total={data.total} onPage={setPage} />}
        </>
      )}
    </>
  );
}
