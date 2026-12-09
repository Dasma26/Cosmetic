'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Archive, Copy, Eye, EyeOff, Package, Plus, Star, Trash2 } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useDebounce } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import type { Paged, ProductCard } from '@/lib/types';
import { Thumb } from '@/components/admin/bits';
import { Button, btnClass } from '@/components/ui/button';
import { DataTable, type Column } from '@/components/ui/data-table';
import { Badge, EmptyState, ErrorState } from '@/components/ui/feedback';
import { ExportButtons } from '@/components/ui/export-buttons';
import { FilterBar, PageHeader, Pagination, Tabs } from '@/components/ui/layout-bits';
import { useConfirm } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';

const TABS = ['all', 'PUBLISHED', 'DRAFT', 'SCHEDULED', 'ARCHIVED', 'low'] as const;
type Tab = (typeof TABS)[number];

export default function ProductsPage() {
  const { t, L, money } = useI18n();
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const { can } = useAuth();
  const [tab, setTab] = useState<Tab>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const q = useDebounce(search);

  const params = { page, pageSize: 20, q: q || undefined, sort: 'newest', ...(tab === 'low' ? { lowStock: true } : tab !== 'all' ? { status: tab } : {}) };
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['admin', 'products', params], queryFn: () => api.get<Paged<ProductCard>>('/admin/products', params), placeholderData: (p) => p });
  const done = () => qc.invalidateQueries({ queryKey: ['admin', 'products'] });
  const err = (e: unknown) => toast.error(errorMessage(e));

  const bulk = useMutation({
    mutationFn: (status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED') => api.patch('/admin/products/bulk-status', { ids: [...sel], status }),
    onSuccess: () => { toast.success(t('Produits mis à jour', 'Products updated')); setSel(new Set()); done(); },
    onError: err,
  });
  const dup = useMutation({ mutationFn: (id: string) => api.post<{ id: string }>(`/admin/products/${id}/duplicate`), onSuccess: (p) => { toast.success(t('Fiche dupliquée', 'Product duplicated')); done(); router.push(`/admin/produits/${p.id}`); }, onError: err });
  const del = useMutation({ mutationFn: (id: string) => api.del(`/admin/products/${id}`), onSuccess: () => { toast.success(t('Produit supprimé', 'Product deleted')); done(); }, onError: err });

  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const statusBadge = (s: string) => {
    const map: Record<string, [string, 'success' | 'neutral' | 'info' | 'warning']> = { PUBLISHED: [t('En ligne', 'Live'), 'success'], DRAFT: [t('Brouillon', 'Draft'), 'neutral'], SCHEDULED: [t('Programmé', 'Scheduled'), 'info'], ARCHIVED: [t('Archivé', 'Archived'), 'warning'] };
    const [label, tone] = map[s] ?? [s, 'neutral'];
    return <Badge tone={tone} dot>{label}</Badge>;
  };

  const columns: Column<ProductCard>[] = [
    { key: 'sel', header: '', hideOnMobile: true, className: 'w-10', cell: (p) => <input type="checkbox" aria-label={L(p.name)} className="h-4 w-4 accent-[var(--c-primary)]" checked={sel.has(p.id)} onClick={(e) => e.stopPropagation()} onChange={() => toggle(p.id)} /> },
    { key: 'name', header: t('Produit', 'Product'), primary: true, cell: (p) => (
      <span className="flex items-center gap-3">
        <Thumb src={p.image?.thumbUrl ?? p.image?.url} className="h-12 w-12" />
        <span className="min-w-0">
          <span className="block truncate font-medium">{L(p.name)}</span>
          <span className="flex items-center gap-2 text-xs text-muted">
            {p.variantsCount} {t('contenance(s)', 'size(s)')}
            {!!p.missingTranslations?.length && <span className="text-warn">· {t('traduction manquante', 'missing translation')}</span>}
          </span>
        </span>
      </span>
    ) },
    { key: 'status', header: t('Statut', 'Status'), corner: true, cell: (p) => statusBadge(p.status) },
    { key: 'price', header: t('Prix', 'Price'), highlight: true, cell: (p) => <span>{p.priceFrom ? `${t('dès', 'from')} ` : ''}{money(p.priceCents)}</span> },
    { key: 'stock', header: 'Stock', cell: (p) => (p.inStock ? <span className={p.lowStock ? 'inline-flex items-center gap-1 text-warn' : ''}>{p.lowStock && <AlertTriangle className="h-3.5 w-3.5" />}{p.stock}</span> : <Badge tone="danger">{t('Rupture', 'Out')}</Badge>) },
    { key: 'rating', header: t('Avis', 'Reviews'), hideOnMobile: true, cell: (p) => (p.reviewCount ? <span className="inline-flex items-center gap-1"><Star className="h-3.5 w-3.5 fill-warn text-warn" />{p.averageRating} <span className="text-muted">({p.reviewCount})</span></span> : <span className="text-muted">—</span>) },
    { key: 'sold', header: t('Ventes', 'Sold'), hideOnMobile: true, align: 'right', cell: (p) => p.soldCount },
    ...(can('catalog')
      ? [{ key: 'actions', header: '', align: 'right' as const, hideOnMobile: true, cell: (p: ProductCard) => (
          <span className="inline-flex gap-1" onClick={(e) => e.stopPropagation()}>
            <Button size="icon" variant="ghost" icon={Copy} aria-label={t('Dupliquer', 'Duplicate')} onClick={() => dup.mutate(p.id)} />
            <Button size="icon" variant="ghost" icon={Trash2} className="text-bad" aria-label={t('Supprimer', 'Delete')} onClick={async () => { if (await confirm({ title: t('Supprimer ce produit ?', 'Delete this product?'), message: t("Les commandes passées conservent leurs lignes. Pensez plutôt à l'archiver.", 'Past orders keep their lines. Consider archiving instead.'), danger: true })) del.mutate(p.id); }} />
          </span>
        ) }]
      : []),
  ];

  return (
    <>
      <PageHeader title={t('Produits', 'Products')} description={t('Votre catalogue : fiches, contenances, stocks et visuels.', 'Your catalogue: listings, sizes, stock and visuals.')} actions={can('catalog') && <Link href="/admin/produits/nouveau" className={btnClass('primary')}><Plus className="h-4 w-4" />{t('Nouveau produit', 'New product')}</Link>} />
      <Tabs
        value={tab}
        onChange={(k) => { setTab(k); setPage(1); setSel(new Set()); }}
        tabs={[
          { key: 'all', label: t('Tous', 'All') },
          { key: 'PUBLISHED', label: t('En ligne', 'Live') },
          { key: 'DRAFT', label: t('Brouillons', 'Drafts') },
          { key: 'SCHEDULED', label: t('Programmés', 'Scheduled') },
          { key: 'ARCHIVED', label: t('Archivés', 'Archived') },
          { key: 'low', label: t('Stock faible', 'Low stock'), icon: AlertTriangle },
        ]}
      />
      <FilterBar search={search} onSearch={(v) => { setSearch(v); setPage(1); }} placeholder={t('Nom, SKU…', 'Name, SKU…')} actions={<ExportButtons path="/admin/products/export" filename="catalogue-stocks" query={{ q: q || undefined, ...(tab === 'low' ? { lowStock: true } : tab !== 'all' ? { status: tab } : {}) }} />} />
      {sel.size > 0 && (
        <div className="card-soft mb-4 flex flex-wrap items-center justify-between gap-3 p-3">
          <span className="text-sm font-medium">{sel.size} {t('sélectionné(s)', 'selected')}</span>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" icon={Eye} onClick={() => bulk.mutate('PUBLISHED')}>{t('Publier', 'Publish')}</Button>
            <Button size="sm" variant="outline" icon={EyeOff} onClick={() => bulk.mutate('DRAFT')}>{t('Brouillon', 'Draft')}</Button>
            <Button size="sm" variant="outline" icon={Archive} onClick={() => bulk.mutate('ARCHIVED')}>{t('Archiver', 'Archive')}</Button>
          </div>
        </div>
      )}
      {isError ? <ErrorState onRetry={() => refetch()} /> : (
        <>
          <DataTable columns={columns} rows={data?.items} rowKey={(p) => p.id} loading={isLoading} selected={sel} onRowClick={(p) => router.push(`/admin/produits/${p.id}`)} empty={<div className="card"><EmptyState icon={Package} title={t('Aucun produit', 'No products')} text={t('Créez votre première fiche produit.', 'Create your first product.')} action={can('catalog') ? <Link href="/admin/produits/nouveau" className={btnClass('primary')}>{t('Nouveau produit', 'New product')}</Link> : undefined} /></div>} />
          {data && <Pagination page={data.page} pageCount={data.pageCount} total={data.total} onPage={setPage} />}
        </>
      )}
    </>
  );
}
