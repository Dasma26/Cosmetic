'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { CalendarHeart, Loader2, Search, Tag, X } from 'lucide-react';
import { api } from '@/lib/api';
import { useDebounce } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import type { Localized, ProductCard } from '@/lib/types';
import { Picture } from './picture';

interface SearchResult {
  products: ProductCard[];
  categories: { id: string; slug: string; name: Localized }[];
  services: { id: string; slug: string; name: Localized; priceCents: number }[];
}

/** Recherche instantanée plein écran : produits, catégories et prestations */
export function SearchOverlay({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, L, money } = useI18n();
  const router = useRouter();
  const [q, setQ] = useState('');
  const debounced = useDebounce(q.trim(), 250);
  const inputRef = useRef<HTMLInputElement>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const { data, isFetching } = useQuery({
    queryKey: ['search', debounced],
    queryFn: () => api.get<SearchResult>('/catalog/search', { q: debounced }),
    enabled: open && debounced.length >= 2,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    setTimeout(() => inputRef.current?.focus(), 80);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!q.trim()) return;
    onClose();
    router.push(`/boutique?q=${encodeURIComponent(q.trim())}`);
  };

  const empty = debounced.length >= 2 && data && !data.products.length && !data.categories.length && !data.services.length;

  if (!mounted) return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[80] overflow-y-auto bg-canvas/95 backdrop-blur-md" role="dialog" aria-modal aria-label={t('Recherche', 'Search')}>
          <div className="mx-auto max-w-3xl px-4 pb-16 pt-5 sm:pt-12">
            <form onSubmit={submit} className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" />
                <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Rechercher un soin, une prestation…', 'Search for a product or service…')} className="input !rounded-full !py-3.5 pl-12 pr-12 text-base" type="search" autoComplete="off" />
                {isFetching && <Loader2 className="absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted" />}
              </div>
              <button type="button" onClick={onClose} className="btn btn-ghost btn-icon" aria-label={t('Fermer', 'Close')}>
                <X className="h-5 w-5" />
              </button>
            </form>

            <div className="mt-6 space-y-6">
              {debounced.length < 2 && <p className="text-center text-sm text-muted">{t('Tapez au moins 2 lettres.', 'Type at least 2 letters.')}</p>}
              {empty && <p className="py-10 text-center text-muted">{t('Aucun résultat pour cette recherche.', 'No results for this search.')}</p>}

              {!!data?.categories.length && (
                <div className="flex flex-wrap gap-2">
                  {data.categories.map((c) => (
                    <Link key={c.id} href={`/boutique?category=${c.slug}`} onClick={onClose} className="chip border-line bg-soft text-ink hover:border-primary">
                      <Tag className="h-3.5 w-3.5 text-primary" />
                      {L(c.name)}
                    </Link>
                  ))}
                </div>
              )}

              {!!data?.products.length && (
                <ul className="grid gap-3 sm:grid-cols-2">
                  {data.products.map((p, i) => (
                    <motion.li key={p.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}>
                      <Link href={`/boutique/${p.slug}`} onClick={onClose} className="card card-hover flex items-center gap-3 p-2.5">
                        <span className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-soft">
                          <Picture image={p.image} alt={L(p.name)} fit="contain" className="h-full w-full" sizes="64px" />
                        </span>
                        <span className="min-w-0">
                          <span className="line-clamp-2 text-sm font-medium leading-snug">{L(p.name)}</span>
                          <span className="text-sm text-primary">{money(p.priceCents)}</span>
                        </span>
                      </Link>
                    </motion.li>
                  ))}
                </ul>
              )}

              {!!data?.services.length && (
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">{t('Prestations', 'Services')}</p>
                  <ul className="space-y-2">
                    {data.services.map((s) => (
                      <li key={s.id}>
                        <Link href={`/rendez-vous?service=${s.slug}`} onClick={onClose} className="card card-hover flex items-center gap-3 p-3">
                          <CalendarHeart className="h-5 w-5 text-primary" />
                          <span className="flex-1 text-sm font-medium">{L(s.name)}</span>
                          <span className="text-sm text-muted">{money(s.priceCents)}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
