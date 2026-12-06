'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { api } from '@/lib/api';
import { cx } from '@/lib/format';
import { useDebounce } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import type { Localized, Paged, ProductCard } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { EmptyState, Skeleton } from '@/components/ui/feedback';
import { SearchInput } from '@/components/ui/layout-bits';
import { Modal } from '@/components/ui/overlay';
import { Thumb } from './bits';

export interface PickedProduct {
  id: string;
  name: Localized;
  slug: string;
  image: string | null;
}

/** Choix de produits du catalogue (produits liés, kits) */
export function ProductPicker({ open, onClose, onPick, exclude = [], multiple = true }: { open: boolean; onClose: () => void; onPick: (items: PickedProduct[]) => void; exclude?: string[]; multiple?: boolean }) {
  const { t, L } = useI18n();
  const [search, setSearch] = useState('');
  const [sel, setSel] = useState<Map<string, PickedProduct>>(new Map());
  const q = useDebounce(search);
  const { data, isLoading } = useQuery({ queryKey: ['admin', 'product-picker', q], queryFn: () => api.get<Paged<ProductCard>>('/admin/products', { q: q || undefined, pageSize: 30, sort: 'newest' }), enabled: open });
  const items = (data?.items ?? []).filter((p) => !exclude.includes(p.id));

  const toggle = (p: ProductCard) =>
    setSel((s) => {
      const n = multiple ? new Map(s) : new Map<string, PickedProduct>();
      if (s.has(p.id)) n.delete(p.id);
      else n.set(p.id, { id: p.id, name: p.name, slug: p.slug, image: p.image?.thumbUrl ?? p.image?.url ?? null });
      return n;
    });
  const close = () => { setSel(new Map()); setSearch(''); onClose(); };

  return (
    <Modal open={open} onClose={close} size="lg" title={t('Choisir des produits', 'Choose products')} footer={<><Button variant="outline" onClick={close}>{t('Annuler', 'Cancel')}</Button><Button disabled={!sel.size} onClick={() => { onPick([...sel.values()]); close(); }}>{t('Ajouter', 'Add')} {sel.size ? `(${sel.size})` : ''}</Button></>}>
      <SearchInput value={search} onChange={setSearch} />
      <div className="mt-4 max-h-[50vh] space-y-2 overflow-y-auto">
        {isLoading ? Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-16" />) : !items.length ? <EmptyState title={t('Aucun produit', 'No products')} /> : items.map((p) => {
          const on = sel.has(p.id);
          return (
            <button key={p.id} type="button" onClick={() => toggle(p)} className={cx('flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition', on ? 'border-primary bg-primary/8' : 'border-line hover:border-primary/50')}>
              <Thumb src={p.image?.thumbUrl ?? p.image?.url} />
              <span className="min-w-0 flex-1 truncate font-medium">{L(p.name)}</span>
              {on && <Check className="h-5 w-5 text-primary" />}
            </button>
          );
        })}
      </div>
    </Modal>
  );
}
