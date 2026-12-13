'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, Euro, ExternalLink, Handshake, Plus, Receipt, SlidersHorizontal, UserCheck } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useDebounce } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import { STATUS_LABELS, type ResellerProfile, type ResellerStatus } from '@/lib/reseller';
import type { Paged } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { DataTable, type Column } from '@/components/ui/data-table';
import { Badge, EmptyState, ErrorState } from '@/components/ui/feedback';
import { Checkbox } from '@/components/ui/form';
import { FilterBar, PageHeader, Pagination, StatCard, Tabs } from '@/components/ui/layout-bits';
import { Drawer } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';
import { emptyReseller, ResellerFields } from './reseller-fields';

type Row = ResellerProfile & { orderCount: number; revenueCents: number };
interface Summary {
  counts: Record<ResellerStatus, number>;
  orders: number;
  revenueCents: number;
}

export function ResellerList() {
  const { t, money, date } = useI18n();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const { can } = useAuth();
  const [status, setStatus] = useState<'ALL' | ResellerStatus>('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(emptyReseller);
  const [approve, setApprove] = useState(true);
  const [saving, setSaving] = useState(false);
  const q = useDebounce(search);
  const params = { page, pageSize: 30, q: q || undefined, status: status === 'ALL' ? undefined : status };
  const list = useQuery({ queryKey: ['admin', 'resellers', params], queryFn: () => api.get<Paged<Row>>('/admin/resellers', params), placeholderData: (p) => p });
  const summary = useQuery({ queryKey: ['admin', 'resellers', 'summary'], queryFn: () => api.get<Summary>('/admin/resellers/summary') });
  const counts = summary.data?.counts;

  const create = async () => {
    setSaving(true);
    try {
      const created = await api.post<{ id: string }>('/admin/resellers', { ...form, volumeEstimate: undefined, approve });
      setAdding(false);
      setForm(emptyReseller);
      qc.invalidateQueries({ queryKey: ['admin'] });
      toast.success(approve ? t('Revendeur ajouté et invité par e-mail', 'Reseller added and invited by email') : t('Fiche créée', 'Record created'));
      router.push(`/admin/revendeurs/${created.id}`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const columns: Column<Row>[] = [
    { key: 'name', header: t('Revendeur', 'Reseller'), primary: true, cell: (r) => <span className="block min-w-0"><span className="block truncate font-medium">{r.companyName}</span><span className="block truncate text-xs text-muted">{r.firstName} {r.lastName} · {r.city}</span></span> },
    { key: 'status', header: t('Statut', 'Status'), corner: true, cell: (r) => <Badge tone={STATUS_LABELS[r.status].tone} dot>{t(STATUS_LABELS[r.status].fr, STATUS_LABELS[r.status].en)}</Badge> },
    { key: 'orders', header: t('Commandes', 'Orders'), noLabel: true, cell: (r) => <span className="inline-flex items-center gap-1.5"><Receipt className="h-3.5 w-3.5 text-muted" />{r.orderCount}</span> },
    { key: 'revenue', header: t('Achats', 'Purchases'), highlight: true, cell: (r) => <span className="font-medium">{money(r.revenueCents)}</span> },
    { key: 'since', header: t('Demande', 'Applied'), hideOnMobile: true, cell: (r) => <span className="text-muted">{date(r.createdAt, { day: 'numeric', month: 'short', year: 'numeric' })}</span> },
  ];

  return (
    <>
      <PageHeader
        title={t('Revendeurs', 'Resellers')}
        description={t('Demandes reçues, comptes actifs et ventes au tarif professionnel.', 'Applications, active accounts and trade sales.')}
        actions={
          <>
            <Link href="/devenir-revendeur" target="_blank" className="btn btn-ghost btn-sm"><ExternalLink className="h-4 w-4" />{t('Page publique', 'Public page')}</Link>
            {can('settings') && <Link href="/admin/revendeurs/regles" className="btn btn-outline btn-sm"><SlidersHorizontal className="h-4 w-4" />{t('Règles', 'Rules')}</Link>}
            <Button size="sm" icon={Plus} onClick={() => setAdding(true)}>{t('Ajouter', 'Add')}</Button>
          </>
        }
      />
      <div className="grid grid-cols-2 gap-2 sm:gap-4 lg:grid-cols-4">
        <StatCard label={t('Demandes à étudier', 'To review')} value={counts?.PENDING ?? 0} icon={Clock} tone="warn" />
        <StatCard label={t('Revendeurs actifs', 'Active resellers')} value={counts?.APPROVED ?? 0} icon={UserCheck} tone="ok" delay={0.05} />
        <StatCard label={t('Commandes pro', 'Trade orders')} value={summary.data?.orders ?? 0} icon={Receipt} delay={0.1} />
        <StatCard label={t('Ventes revendeurs', 'Reseller sales')} value={(summary.data?.revenueCents ?? 0) / 100} format={(n) => `${n.toLocaleString()} €`} icon={Euro} delay={0.15} />
      </div>
      <Tabs
        className="mt-4"
        value={status}
        onChange={(v) => { setStatus(v); setPage(1); }}
        tabs={[
          { key: 'ALL', label: t('Tous', 'All') },
          ...(Object.keys(STATUS_LABELS) as ResellerStatus[]).map((k) => ({ key: k, label: t(STATUS_LABELS[k].fr, STATUS_LABELS[k].en), count: counts?.[k] })),
        ]}
      />
      <FilterBar search={search} onSearch={(v) => { setSearch(v); setPage(1); }} placeholder={t('Entreprise, nom, ville, SIRET…', 'Company, name, city, SIRET…')} />
      {list.isError ? (
        <ErrorState onRetry={() => list.refetch()} />
      ) : (
        <>
          <DataTable columns={columns} rows={list.data?.items} rowKey={(r) => r.id} loading={list.isLoading} onRowClick={(r) => router.push(`/admin/revendeurs/${r.id}`)} empty={<div className="card"><EmptyState icon={Handshake} title={t('Aucun revendeur ici', 'No resellers here')} text={t('Les demandes envoyées depuis « Devenir revendeur » arrivent sur cette page.', 'Applications from “Become a reseller” land here.')} /></div>} />
          {list.data && <Pagination page={list.data.page} pageCount={list.data.pageCount} total={list.data.total} onPage={setPage} />}
        </>
      )}

      <Drawer
        open={adding}
        onClose={() => setAdding(false)}
        title={t('Ajouter un revendeur', 'Add a reseller')}
        description={t('Après un échange de vive voix, créez son accès vous-même.', 'After talking with them, create their access yourself.')}
        footer={
          <>
            <Button variant="outline" onClick={() => setAdding(false)}>{t('Annuler', 'Cancel')}</Button>
            <Button loading={saving} onClick={create} disabled={!form.email || !form.companyName || !form.firstName || !form.lastName || !form.city || !form.phone}>{approve ? t('Créer et inviter', 'Create and invite') : t('Créer la fiche', 'Create record')}</Button>
          </>
        }
      >
        <ResellerFields value={form} onChange={setForm} />
        <div className="mt-4">
          <Checkbox checked={approve} onChange={setApprove} label={t('Valider tout de suite et envoyer l’e-mail d’accès', 'Approve now and send the access email')} />
        </div>
      </Drawer>
    </>
  );
}
