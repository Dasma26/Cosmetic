'use client';

import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { Heart, Star } from 'lucide-react';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import type { ProductCard } from '@/lib/types';
import { Badge, EmptyState, ErrorState, SkeletonCards } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/layout-bits';
import { useToast } from '@/components/ui/toast';

export default function WishlistPage() {
  const { t, L, money } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['account', 'wishlist'], queryFn: () => api.get<ProductCard[]>('/account/wishlist') });
  const remove = useMutation({
    mutationFn: (id: string) => api.del(`/account/wishlist/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['account', 'wishlist'] });
      toast.success(t('Retiré de vos favoris', 'Removed from favourites'));
    },
    onError: (e) => toast.error(e),
  });

  return (
    <>
      <PageHeader title={t('Mes favoris', 'My favourites')} description={t('Les produits que vous avez aimés.', 'The products you loved.')} />
      {isError ? (
        <ErrorState onRetry={() => refetch()} />
      ) : isLoading ? (
        <SkeletonCards count={3} />
      ) : !data?.length ? (
        <div className="card">
          <EmptyState icon={Heart} title={t('Pas encore de favori', 'No favourites yet')} text={t('Appuyez sur le cœur d’un produit pour le retrouver ici.', 'Tap the heart on a product to find it here.')} />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
          <AnimatePresence>
            {data.map((p, i) => (
              <motion.article key={p.id} layout initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ delay: Math.min(i, 8) * 0.04 }} className="card card-hover group relative overflow-hidden">
                <Link href={`/boutique/${p.slug}`} className="block">
                  <div className="relative aspect-[4/5] overflow-hidden bg-soft">
                    {p.image?.url && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.image.url} alt={L(p.image.alt) || L(p.name)} className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105 group-hover:opacity-0" loading="lazy" />
                    )}
                    {(p.hoverImage?.url ?? p.image?.url) && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={(p.hoverImage?.url ?? p.image?.url)!} alt="" className="absolute inset-0 h-full w-full object-cover opacity-0 transition duration-500 group-hover:opacity-100" loading="lazy" />
                    )}
                    <div className="absolute left-3 top-3 flex flex-col gap-1">
                      {p.isNew && <Badge tone="primary">{t('Nouveau', 'New')}</Badge>}
                      {!p.inStock && <Badge tone="danger">{t('Épuisé', 'Sold out')}</Badge>}
                    </div>
                  </div>
                  <div className="p-4">
                    <h3 className="line-clamp-2 font-medium leading-snug">{L(p.name)}</h3>
                    <div className="mt-2 flex items-center justify-between">
                      <p className="font-semibold">
                        {p.priceFrom && <span className="mr-1 text-xs font-normal text-muted">{t('dès', 'from')}</span>}
                        {money(p.priceCents)}
                      </p>
                      {p.reviewCount > 0 && (
                        <span className="flex items-center gap-1 text-xs text-muted">
                          <Star className="h-3.5 w-3.5 fill-warn text-warn" />
                          {p.averageRating.toFixed(1)}
                        </span>
                      )}
                    </div>
                  </div>
                </Link>
                <button type="button" onClick={() => remove.mutate(p.id)} className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-canvas/90 text-primary shadow backdrop-blur transition hover:scale-110" aria-label={t('Retirer des favoris', 'Remove from favourites')}>
                  <Heart className="h-5 w-5 fill-current" />
                </button>
              </motion.article>
            ))}
          </AnimatePresence>
        </div>
      )}
    </>
  );
}
