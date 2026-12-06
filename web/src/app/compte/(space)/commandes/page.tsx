'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { ChevronRight, Package, Truck } from 'lucide-react';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { orderStatusMeta } from '@/lib/status';
import type { OrderListItem, Paged } from '@/lib/types';
import { Badge, EmptyState, ErrorState, SkeletonCards } from '@/components/ui/feedback';
import { PageHeader, Pagination } from '@/components/ui/layout-bits';

export default function OrdersPage() {
  const { t, L, money, date } = useI18n();
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['account', 'orders', page], queryFn: () => api.get<Paged<OrderListItem>>('/account/orders', { page, pageSize: 10 }), placeholderData: (prev) => prev });

  return (
    <>
      <PageHeader title={t('Mes commandes', 'My orders')} description={t('Suivez vos achats et téléchargez vos factures.', 'Follow your purchases and download your invoices.')} />
      {isError ? (
        <ErrorState onRetry={() => refetch()} />
      ) : isLoading ? (
        <SkeletonCards count={3} className="!grid-cols-1" />
      ) : !data?.items.length ? (
        <div className="card">
          <EmptyState icon={Package} title={t('Aucune commande pour le moment', 'No orders yet')} text={t('Vos prochaines commandes apparaîtront ici avec leur suivi de livraison.', 'Your next orders will appear here with their delivery tracking.')} />
        </div>
      ) : (
        <>
          <div className="space-y-3">
            {data.items.map((o, i) => {
              const meta = orderStatusMeta(o.status, t);
              return (
                <motion.div key={o.id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.04 }}>
                  <Link href={`/compte/commandes/${o.id}`} className="card card-hover flex items-center gap-4 p-4">
                    <div className="flex -space-x-3">
                      {o.thumbs.slice(0, 3).map((th, idx) => (
                        <span key={idx} className="h-14 w-14 shrink-0 overflow-hidden rounded-2xl border-2 border-canvas bg-soft">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          {th.imageUrl ? <img src={th.imageUrl} alt={L(th.name)} className="h-full w-full object-cover" /> : <Package className="m-auto h-full w-5 text-muted" />}
                        </span>
                      ))}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold">{o.number}</p>
                        <Badge tone={meta.tone} dot>
                          {meta.label}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-sm text-muted">
                        {date(o.createdAt)} · {o.itemCount} {t(o.itemCount > 1 ? 'articles' : 'article', o.itemCount > 1 ? 'items' : 'item')}
                      </p>
                      {o.tracking && (
                        <p className="mt-1 flex items-center gap-1.5 text-xs text-primary">
                          <Truck className="h-3.5 w-3.5" />
                          {o.tracking.carrierName} · {o.tracking.trackingNumber}
                        </p>
                      )}
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-semibold">{money(o.totalCents, o.currency)}</p>
                      <ChevronRight className="ml-auto mt-1 h-5 w-5 text-muted" />
                    </div>
                  </Link>
                </motion.div>
              );
            })}
          </div>
          <Pagination page={data.page} pageCount={data.pageCount} total={data.total} onPage={setPage} />
        </>
      )}
    </>
  );
}
