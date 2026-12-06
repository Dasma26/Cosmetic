'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Download, Mail, ShoppingBag, Users } from 'lucide-react';
import { api, downloadFile, errorMessage } from '@/lib/api';
import { useDebounce } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import type { Paged } from '@/lib/types';
import { Avatar } from '@/components/brand/brand';
import { Button } from '@/components/ui/button';
import { DataTable, type Column } from '@/components/ui/data-table';
import { Badge, EmptyState, ErrorState } from '@/components/ui/feedback';
import { Select } from '@/components/ui/form';
import { PageHeader, Pagination, SearchInput } from '@/components/ui/layout-bits';
import { useToast } from '@/components/ui/toast';
import type { CustomerRow } from '@/components/admin/customer-types';


export default function CustomersPage() {
  const { t, money, date } = useI18n();
  const router = useRouter();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('recent');
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(1);
  const q = useDebounce(search);
  const params = { page, pageSize: 30, q: q || undefined, sort, ...(filter === 'marketing' ? { marketing: true } : filter === 'orders' ? { withOrders: true } : {}) };
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['admin', 'customers', params], queryFn: () => api.get<Paged<CustomerRow>>('/admin/customers', params), placeholderData: (p) => p });

  const name = (c: CustomerRow) => [c.firstName, c.lastName].filter(Boolean).join(' ') || c.email;
  const columns: Column<CustomerRow>[] = [
    { key: 'name', header: t('Cliente', 'Customer'), primary: true, cell: (c) => <span className="flex items-center gap-3"><Avatar name={name(c)} className="h-9 w-9 text-xs" /><span className="min-w-0"><span className="block truncate font-medium">{name(c)}</span><span className="block truncate text-xs text-muted">{c.email}</span></span></span> },
    { key: 'orders', header: t('Commandes', 'Orders'), cell: (c) => <span className="inline-flex items-center gap-1.5"><ShoppingBag className="h-3.5 w-3.5 text-muted" />{c.ordersCount}</span> },
    { key: 'spent', header: t('Dépensé', 'Spent'), cell: (c) => <span className="font-medium">{money(c.spentCents)}</span> },
    { key: 'last', header: t('Dernière commande', 'Last order'), hideOnMobile: true, cell: (c) => <span className="text-muted">{c.lastOrderAt ? date(c.lastOrderAt) : '—'}</span> },
    { key: 'since', header: t('Inscrite le', 'Joined'), hideOnMobile: true, cell: (c) => <span className="text-muted">{date(c.createdAt, { day: 'numeric', month: 'short', year: 'numeric' })}</span> },
    { key: 'news', header: 'Newsletter', cell: (c) => (c.marketingConsent ? <Badge tone="success"><Mail className="mr-1 inline h-3 w-3" />{t('Oui', 'Yes')}</Badge> : <Badge tone="neutral">{t('Non', 'No')}</Badge>) },
  ];

  return (
    <>
      <PageHeader title={t('Clientes', 'Customers')} description={t('Vos clientes inscrites, leurs achats et leurs rendez-vous.', 'Your registered customers, their purchases and appointments.')}
        actions={<Button variant="outline" icon={Download} onClick={() => downloadFile('/admin/customers/export', 'clientes.csv', { marketing: filter === 'marketing' ? true : undefined, withOrders: filter === 'orders' ? true : undefined }).catch((e) => toast.error(errorMessage(e)))}>{t('Exporter CSV', 'Export CSV')}</Button>} />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <SearchInput className="w-full sm:max-w-sm" value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder={t('Nom, e-mail, téléphone…', 'Name, email, phone…')} />
        <Select className="!w-auto" value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }}>
          <option value="">{t('Toutes', 'All')}</option>
          <option value="orders">{t('Ayant commandé', 'With orders')}</option>
          <option value="marketing">{t('Inscrites newsletter', 'Newsletter opt-in')}</option>
        </Select>
        <Select className="!w-auto" value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }}>
          <option value="recent">{t('Plus récentes', 'Newest')}</option>
          <option value="name">{t('Nom', 'Name')}</option>
          <option value="spent">{t('Plus dépensé', 'Top spenders')}</option>
          <option value="orders">{t('Plus de commandes', 'Most orders')}</option>
        </Select>
      </div>
      {isError ? <ErrorState onRetry={() => refetch()} /> : (
        <>
          <DataTable columns={columns} rows={data?.items} rowKey={(c) => c.id} loading={isLoading} onRowClick={(c) => router.push(`/admin/clientes/${c.id}`)} empty={<div className="card"><EmptyState icon={Users} title={t('Aucune cliente', 'No customers')} /></div>} />
          {data && <Pagination page={data.page} pageCount={data.pageCount} total={data.total} onPage={setPage} />}
        </>
      )}
    </>
  );
}
