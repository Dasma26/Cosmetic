'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Megaphone, Trash2, UserCheck, UserMinus, UserPlus } from 'lucide-react';
import { api, downloadFile, errorMessage } from '@/lib/api';
import { useDebounce } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import type { Paged } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { DataTable, type Column } from '@/components/ui/data-table';
import { Badge, EmptyState, ErrorState } from '@/components/ui/feedback';
import { PageHeader, Pagination, SearchInput, StatCard, Tabs } from '@/components/ui/layout-bits';
import { useConfirm } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';
import { CampaignsPanel } from '@/components/admin/campaigns-panel';

type Status = 'ALL' | 'SUBSCRIBED' | 'PENDING' | 'UNSUBSCRIBED';
interface Sub { id: string; email: string; locale: string; status: Exclude<Status, 'ALL'>; confirmedAt: string | null; createdAt: string }

function SubscribersView() {
  const { t, date } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useState<Status>('ALL');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const q = useDebounce(search);
  const params = { page, pageSize: 50, q: q || undefined, status: tab === 'ALL' ? undefined : tab };
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['admin', 'newsletter', params], queryFn: () => api.get<Paged<Sub> & { counts: Record<string, number> }>('/admin/newsletter/subscribers', params), placeholderData: (p) => p });
  const remove = useMutation({ mutationFn: (id: string) => api.del(`/admin/newsletter/subscribers/${id}`), onSuccess: () => { toast.success(t('Abonnée supprimée', 'Subscriber removed')); qc.invalidateQueries({ queryKey: ['admin', 'newsletter'] }); }, onError: (e) => toast.error(errorMessage(e)) });
  const counts = data?.counts ?? {};

  const tone = { SUBSCRIBED: 'success', PENDING: 'warning', UNSUBSCRIBED: 'neutral' } as const;
  const label = { SUBSCRIBED: t('Inscrite', 'Subscribed'), PENDING: t('À confirmer', 'Pending'), UNSUBSCRIBED: t('Désinscrite', 'Unsubscribed') };
  const columns: Column<Sub>[] = [
    { key: 'email', header: 'E-mail', primary: true, cell: (s) => <span className="font-medium">{s.email}</span> },
    { key: 'status', header: t('Statut', 'Status'), cell: (s) => <Badge tone={tone[s.status]} dot>{label[s.status]}</Badge> },
    { key: 'lang', header: t('Langue', 'Language'), hideOnMobile: true, cell: (s) => s.locale.toUpperCase() },
    { key: 'date', header: t('Inscription', 'Signed up'), cell: (s) => <span className="text-muted">{date(s.createdAt)}</span> },
    { key: 'del', header: '', align: 'right', hideOnMobile: true, cell: (s) => <Button size="icon" variant="ghost" icon={Trash2} className="text-bad" aria-label={t('Supprimer', 'Delete')} onClick={async () => { if (await confirm({ title: t('Supprimer cette abonnée ?', 'Remove this subscriber?'), message: t('Action définitive (droit à l’effacement).', 'This is permanent (right to erasure).'), danger: true })) remove.mutate(s.id); }} /> },
  ];

  return (
    <>
      <div className="mb-4 flex justify-end"><Button variant="outline" icon={Download} onClick={() => downloadFile('/admin/newsletter/subscribers/export', 'abonnes-newsletter.csv').catch((e) => toast.error(errorMessage(e)))}>{t('Exporter CSV', 'Export CSV')}</Button></div>
      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label={t('Inscrites', 'Subscribed')} value={counts.SUBSCRIBED ?? 0} icon={UserCheck} tone="ok" />
        <StatCard label={t('En attente de confirmation', 'Awaiting confirmation')} value={counts.PENDING ?? 0} icon={UserPlus} tone="warn" delay={0.05} />
        <StatCard label={t('Désinscrites', 'Unsubscribed')} value={counts.UNSUBSCRIBED ?? 0} icon={UserMinus} delay={0.1} />
      </div>
      <Tabs value={tab} onChange={(k) => { setTab(k); setPage(1); }} tabs={[{ key: 'ALL', label: t('Toutes', 'All') }, { key: 'SUBSCRIBED', label: label.SUBSCRIBED }, { key: 'PENDING', label: label.PENDING }, { key: 'UNSUBSCRIBED', label: label.UNSUBSCRIBED }]} />
      <div className="my-4"><SearchInput className="w-full sm:max-w-sm" value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="E-mail…" /></div>
      {isError ? <ErrorState onRetry={() => refetch()} /> : (
        <>
          <DataTable columns={columns} rows={data?.items} rowKey={(s) => s.id} loading={isLoading} empty={<div className="card"><EmptyState icon={Megaphone} title={t('Aucune abonnée', 'No subscribers')} /></div>} />
          {data && <Pagination page={data.page} pageCount={data.pageCount} total={data.total} onPage={setPage} />}
        </>
      )}
    </>
  );
}

export default function NewsletterPage() {
  const { t } = useI18n();
  const [view, setView] = useState<'campaigns' | 'subscribers'>('campaigns');
  return (
    <>
      <PageHeader title="Newsletter" description={t('Écrivez à votre communauté et gérez vos abonnées (double confirmation, conforme RGPD).', 'Write to your community and manage subscribers (double opt-in, GDPR compliant).')} />
      <div className="mb-6">
        <Tabs value={view} onChange={(k) => setView(k as 'campaigns' | 'subscribers')} tabs={[{ key: 'campaigns', label: t('Campagnes', 'Campaigns') }, { key: 'subscribers', label: t('Abonnées', 'Subscribers') }]} />
      </div>
      {view === 'campaigns' ? <CampaignsPanel /> : <SubscribersView />}
    </>
  );
}
