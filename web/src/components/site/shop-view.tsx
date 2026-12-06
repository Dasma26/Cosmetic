'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { PackageSearch, Search, SlidersHorizontal, X } from 'lucide-react';
import { api } from '@/lib/api';
import { cx } from '@/lib/format';
import { useDebounce } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import type { CategoryNode, Facets } from '@/lib/shop-types';
import type { Paged, ProductCard } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState, SkeletonCards } from '@/components/ui/feedback';
import { Checkbox, Select } from '@/components/ui/form';
import { Pagination } from '@/components/ui/layout-bits';
import { Drawer } from '@/components/ui/overlay';
import { ProductCardView } from './product-card';
import { usePageMeta } from './use-page-meta';

const SORTS = ['position', 'newest', 'bestsellers', 'price_asc', 'price_desc', 'rating'] as const;

function toggle(list: string[], v: string) {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

function FilterGroup({ title, options, selected, onToggle }: { title: string; options: string[]; selected: string[]; onToggle: (v: string) => void }) {
  if (!options.length) return null;
  return (
    <div>
      <h4 className="mb-2.5 text-sm font-semibold">{title}</h4>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = selected.includes(o);
          return (
            <button key={o} type="button" onClick={() => onToggle(o)} aria-pressed={on} className={cx('chip cursor-pointer capitalize transition', on ? 'border-primary bg-primary text-on-primary' : 'border-line bg-canvas text-ink hover:border-primary')}>
              {o}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Boutique : recherche, catégories, filtres cheveux / bienfaits / labels, tri, pagination — état dans l'URL */
export function ShopView({ category: fixedCategory }: { category?: string }) {
  const { t, L, money } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [sheet, setSheet] = useState(false);

  const category = fixedCategory ?? sp.get('category') ?? '';
  const q = sp.get('q') ?? '';
  const sort = sp.get('sort') ?? 'position';
  const page = Number(sp.get('page') ?? 1) || 1;
  const hairTypes = (sp.get('hair') ?? '').split(',').filter(Boolean);
  const benefits = (sp.get('benefits') ?? '').split(',').filter(Boolean);
  const labels = (sp.get('labels') ?? '').split(',').filter(Boolean);
  const inStock = sp.get('stock') === '1';
  const maxPrice = sp.get('max') ? Number(sp.get('max')) : undefined;

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === '') next.delete(k);
      else next.set(k, v);
    }
    if (!('page' in patch)) next.delete('page');
    const s = next.toString();
    router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
  };

  const [search, setSearch] = useState(q);
  const debouncedSearch = useDebounce(search, 400);
  const pushed = useRef(q);
  // Saisie → URL (après une courte pause)
  useEffect(() => {
    const v = debouncedSearch.trim();
    if (v === q) return;
    pushed.current = v;
    update({ q: v || null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);
  // URL → saisie (ex. recherche lancée depuis l'en-tête)
  useEffect(() => {
    if (q !== pushed.current) {
      pushed.current = q;
      setSearch(q);
    }
  }, [q]);

  const facets = useQuery({ queryKey: ['facets'], queryFn: () => api.get<Facets>('/catalog/filters'), staleTime: 5 * 60_000 });
  const cats = useQuery({ queryKey: ['categories'], queryFn: () => api.get<CategoryNode[]>('/catalog/categories'), staleTime: 5 * 60_000 });
  const products = useQuery({
    queryKey: ['products', { category, q, sort, page, hairTypes, benefits, labels, inStock, maxPrice }],
    queryFn: () => api.get<Paged<ProductCard>>('/catalog/products', { category, q, sort, page, pageSize: 12, hairTypes, benefits, labels, inStock: inStock || undefined, maxPrice }),
    placeholderData: (prev) => prev,
  });

  const flatCats = useMemo(() => (cats.data ?? []).flatMap((c) => [c, ...c.children]), [cats.data]);
  const activeCat = flatCats.find((c) => c.slug === category);
  usePageMeta(activeCat ? L(activeCat.name) : t('Boutique', 'Shop'), activeCat?.description ? L(activeCat.description) : undefined);

  const activeCount = hairTypes.length + benefits.length + labels.length + (inStock ? 1 : 0) + (maxPrice ? 1 : 0);
  const reset = () => {
    setSearch('');
    router.replace(pathname, { scroll: false });
  };

  const filters = (
    <div className="space-y-6">
      <FilterGroup title={t('Type de cheveux', 'Hair type')} options={facets.data?.hairTypes ?? []} selected={hairTypes} onToggle={(v) => update({ hair: toggle(hairTypes, v).join(',') })} />
      <FilterGroup title={t('Bienfaits', 'Benefits')} options={facets.data?.benefits ?? []} selected={benefits} onToggle={(v) => update({ benefits: toggle(benefits, v).join(',') })} />
      <FilterGroup title={t('Engagements', 'Labels')} options={facets.data?.labels ?? []} selected={labels} onToggle={(v) => update({ labels: toggle(labels, v).join(',') })} />
      {facets.data && facets.data.price.max > facets.data.price.min && (
        <div>
          <h4 className="mb-2.5 flex items-center justify-between text-sm font-semibold">
            {t('Budget maximum', 'Max budget')}
            <span className="font-normal text-primary">{money(maxPrice ?? facets.data.price.max)}</span>
          </h4>
          <input type="range" min={facets.data.price.min} max={facets.data.price.max} step={100} value={maxPrice ?? facets.data.price.max} onChange={(e) => update({ max: Number(e.target.value) >= facets.data!.price.max ? null : e.target.value })} className="w-full accent-[var(--c-primary)]" aria-label={t('Budget maximum', 'Max budget')} />
        </div>
      )}
      <Checkbox checked={inStock} onChange={(v) => update({ stock: v ? '1' : null })} label={t('En stock uniquement', 'In stock only')} />
      {activeCount > 0 && (
        <button type="button" onClick={() => update({ hair: null, benefits: null, labels: null, stock: null, max: null })} className="text-sm text-primary hover:underline">
          {t('Effacer les filtres', 'Clear filters')}
        </button>
      )}
    </div>
  );

  const items = products.data?.items ?? [];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
      <motion.header initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="mb-8 text-center">
        <h1 className="font-heading text-4xl font-semibold sm:text-5xl">{activeCat ? L(activeCat.name) : t('Notre boutique', 'Our shop')}</h1>
        <p className="mx-auto mt-3 max-w-xl text-muted">{activeCat?.description ? L(activeCat.description) : t('Des soins naturels et performants pour des cheveux forts, souples et brillants.', 'Natural, effective care for strong, supple and shiny hair.')}</p>
      </motion.header>

      {/* Catégories */}
      {!!cats.data?.length && (
        <div className="-mx-4 mb-6 flex gap-2 overflow-x-auto px-4 pb-2 scrollbar-none sm:mx-0 sm:flex-wrap sm:justify-center sm:px-0">
          {[{ slug: '', label: t('Tout', 'All') }, ...cats.data.map((c) => ({ slug: c.slug, label: L(c.name) }))].map((c) => {
            const on = c.slug === '' ? !activeCat : activeCat?.slug === c.slug || !!cats.data.find((x) => x.slug === c.slug)?.children.some((ch) => ch.slug === activeCat?.slug);
            return (
              <button key={c.slug || 'all'} type="button" disabled={!!fixedCategory} onClick={() => update({ category: c.slug || null })} className={cx('chip shrink-0 cursor-pointer !px-4 !py-1.5 !text-sm transition', on ? 'border-primary bg-primary text-on-primary' : 'border-line bg-canvas hover:border-primary')}>
                {c.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Barre d'outils */}
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <div className="relative min-w-0 flex-1 basis-56">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('Rechercher un produit…', 'Search products…')} className="input !rounded-full pl-11" type="search" />
        </div>
        <Button variant="outline" icon={SlidersHorizontal} onClick={() => setSheet(true)} className="lg:hidden">
          {t('Filtres', 'Filters')}
          {activeCount > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1 text-xs text-on-primary">{activeCount}</span>}
        </Button>
        <Select value={sort} onChange={(e) => update({ sort: e.target.value === 'position' ? null : e.target.value })} className="!w-auto !rounded-full" aria-label={t('Trier par', 'Sort by')}>
          {SORTS.map((s) => (
            <option key={s} value={s}>
              {{ position: t('Sélection', 'Featured'), newest: t('Nouveautés', 'Newest'), bestsellers: t('Meilleures ventes', 'Best sellers'), price_asc: t('Prix croissant', 'Price: low to high'), price_desc: t('Prix décroissant', 'Price: high to low'), rating: t('Mieux notés', 'Top rated') }[s]}
            </option>
          ))}
        </Select>
      </div>

      <div className="lg:grid lg:grid-cols-[17rem_1fr] lg:gap-10">
        <aside className="hidden lg:block">
          <div className="card sticky top-24 p-5">
            <h3 className="mb-4 font-heading text-lg font-semibold">{t('Affiner', 'Refine')}</h3>
            {filters}
          </div>
        </aside>

        <div>
          {/* Filtres actifs */}
          <AnimatePresence>
            {(activeCount > 0 || q) && (
              <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mb-4 flex flex-wrap items-center gap-2 overflow-hidden">
                {q && (
                  <button type="button" onClick={() => { setSearch(''); update({ q: null }); }} className="chip border-primary/40 bg-soft text-ink">
                    « {q} » <X className="h-3 w-3" />
                  </button>
                )}
                {[...hairTypes.map((v) => ['hair', v, hairTypes] as const), ...benefits.map((v) => ['benefits', v, benefits] as const), ...labels.map((v) => ['labels', v, labels] as const)].map(([key, v, list]) => (
                  <button key={key + v} type="button" onClick={() => update({ [key]: list.filter((x) => x !== v).join(',') })} className="chip border-primary/40 bg-soft capitalize text-ink">
                    {v} <X className="h-3 w-3" />
                  </button>
                ))}
                <button type="button" onClick={reset} className="text-sm text-primary hover:underline">
                  {t('Tout effacer', 'Clear all')}
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {products.isError ? (
            <ErrorState onRetry={() => products.refetch()} />
          ) : products.isLoading ? (
            <SkeletonCards count={6} className="grid-cols-2 lg:grid-cols-3" />
          ) : !items.length ? (
            <div className="card">
              <EmptyState icon={PackageSearch} title={t('Aucun produit trouvé', 'No products found')} text={t('Essayez de modifier vos filtres ou votre recherche.', 'Try changing your filters or your search.')} action={<Button onClick={reset}>{t('Réinitialiser', 'Reset')}</Button>} />
            </div>
          ) : (
            <>
              <p className="mb-4 text-sm text-muted">{t(`${products.data!.total} produit(s)`, `${products.data!.total} product(s)`)}</p>
              <div className={cx('grid grid-cols-2 gap-3 transition-opacity sm:gap-5 lg:grid-cols-3', products.isFetching && 'opacity-60')}>
                {items.map((p, i) => (
                  <ProductCardView key={p.id} product={p} index={i} />
                ))}
              </div>
              {products.data!.pageCount > 1 && (
                <div className="mt-10">
                  <Pagination page={products.data!.page} pageCount={products.data!.pageCount} total={products.data!.total} onPage={(p) => update({ page: p === 1 ? null : String(p) })} />
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <Drawer open={sheet} onClose={() => setSheet(false)} title={t('Filtres', 'Filters')} width="max-w-sm" footer={<Button className="w-full" onClick={() => setSheet(false)}>{t(`Voir ${products.data?.total ?? ''} résultat(s)`, `Show ${products.data?.total ?? ''} result(s)`)}</Button>}>
        {filters}
      </Drawer>
    </div>
  );
}
