'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { BadgeCheck, Check, MessageSquareReply, Star, Trash2, X, XCircle } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import type { Localized, Paged } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Badge, EmptyState, ErrorState, SkeletonCards } from '@/components/ui/feedback';
import { Field, Textarea } from '@/components/ui/form';
import { PageHeader, Pagination, Tabs } from '@/components/ui/layout-bits';
import { Modal, useConfirm } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';

interface Review {
  id: string;
  rating: number;
  title: string | null;
  body: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  reply: string | null;
  verifiedPurchase: boolean;
  mediaUrls?: string[];
  createdAt: string;
  product: { id: string; name: Localized; slug: string };
  user: { id: string; firstName: string | null; lastName: string | null; email: string };
}
type Tab = 'PENDING' | 'APPROVED' | 'REJECTED';

export default function ReviewsPage() {
  const { t, L, date } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useState<Tab>('PENDING');
  const [page, setPage] = useState(1);
  const [replying, setReplying] = useState<Review | null>(null);
  const [reply, setReply] = useState('');
  const [zoom, setZoom] = useState<string | null>(null);
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['admin', 'reviews', tab, page], queryFn: () => api.get<Paged<Review>>('/admin/reviews', { status: tab, page, pageSize: 12 }), placeholderData: (p) => p });
  const done = () => { qc.invalidateQueries({ queryKey: ['admin', 'reviews'] }); qc.invalidateQueries({ queryKey: ['admin', 'to-process'] }); };
  const err = (e: unknown) => toast.error(errorMessage(e));

  const moderate = useMutation({ mutationFn: (v: { id: string; status: Tab; reply?: string; mediaUrls?: string[] }) => api.patch(`/admin/reviews/${v.id}`, { status: v.status, ...(v.reply !== undefined ? { reply: v.reply } : {}), ...(v.mediaUrls ? { mediaUrls: v.mediaUrls } : {}) }), onSuccess: () => { toast.success(t('Avis mis à jour', 'Review updated')); setReplying(null); done(); }, onError: err });
  const remove = useMutation({ mutationFn: (id: string) => api.del(`/admin/reviews/${id}`), onSuccess: () => { toast.success(t('Avis supprimé', 'Review deleted')); done(); }, onError: err });

  return (
    <>
      <PageHeader title={t('Avis clientes', 'Customer reviews')} description={t('Seules les clientes ayant acheté le produit peuvent laisser un avis. Validez avant publication.', 'Only customers who bought the product can review it. Approve before publishing.')} />
      <Tabs value={tab} onChange={(k) => { setTab(k); setPage(1); }} tabs={[{ key: 'PENDING', label: t('À modérer', 'To moderate') }, { key: 'APPROVED', label: t('Publiés', 'Published') }, { key: 'REJECTED', label: t('Refusés', 'Rejected') }]} />
      <div className="mt-5">
        {isError ? <ErrorState onRetry={() => refetch()} /> : isLoading ? <SkeletonCards count={3} className="!grid-cols-1" /> : !data?.items.length ? (
          <div className="card"><EmptyState icon={Star} title={t('Aucun avis ici', 'No reviews here')} /></div>
        ) : (
          <>
            <div className="grid gap-2.5 sm:gap-4 lg:grid-cols-2">
              {data.items.map((r, i) => (
                <motion.article key={r.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.04 }} className="card flex flex-col gap-2 p-3 sm:gap-3 sm:p-5">
                  <header className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-0.5" aria-label={`${r.rating}/5`}>{Array.from({ length: 5 }).map((_, n) => <Star key={n} className={n < r.rating ? 'h-4 w-4 fill-warn text-warn' : 'h-4 w-4 text-line'} />)}</div>
                      {r.title && <h3 className="mt-1 font-semibold">{r.title}</h3>}
                    </div>
                    <span className="shrink-0 text-xs text-muted">{date(r.createdAt)}</span>
                  </header>
                  <p className="text-[13px] leading-relaxed sm:text-sm">{r.body}</p>
                  {!!r.mediaUrls?.length && (
                    <div className="flex flex-wrap gap-2">
                      {r.mediaUrls.map((u) => (
                        <div key={u} className="group relative h-16 w-16 overflow-hidden rounded-xl border border-line sm:h-20 sm:w-20">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <button type="button" onClick={() => setZoom(u)} className="h-full w-full"><img src={u} alt="" className="h-full w-full object-cover transition group-hover:scale-105" loading="lazy" /></button>
                          <button type="button" aria-label={t('Retirer cette photo', 'Remove this photo')} title={t('Retirer cette photo', 'Remove this photo')} onClick={async () => { if (await confirm({ title: t('Retirer cette photo ?', 'Remove this photo?'), message: t('Le texte de l’avis est conservé.', 'The review text is kept.'), danger: true })) moderate.mutate({ id: r.id, status: r.status, mediaUrls: r.mediaUrls!.filter((x) => x !== u) }); }} className="absolute right-1 top-1 rounded-full bg-black/60 p-0.5 text-white opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100"><XCircle className="h-4 w-4" /></button>
                        </div>
                      ))}
                    </div>
                  )}
                  {r.reply && <p className="rounded-2xl bg-primary/8 p-3 text-sm"><span className="mb-0.5 block text-xs font-semibold uppercase text-primary">{t('Votre réponse', 'Your reply')}</span>{r.reply}</p>}
                  <footer className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2 sm:pt-3">
                    <div className="min-w-0 text-xs text-muted">
                      <p className="flex items-center gap-1.5">{r.user.firstName} {r.user.lastName?.[0]}. {r.verifiedPurchase && <Badge tone="success"><BadgeCheck className="mr-1 inline h-3 w-3" />{t('Achat vérifié', 'Verified')}</Badge>}</p>
                      <Link href={`/admin/produits/${r.product.id}`} className="truncate text-primary hover:underline">{L(r.product.name)}</Link>
                    </div>
                    <div className="flex gap-1">
                      {r.status !== 'APPROVED' && <Button size="sm" icon={Check} onClick={() => moderate.mutate({ id: r.id, status: 'APPROVED' })}>{t('Publier', 'Publish')}</Button>}
                      {r.status !== 'REJECTED' && <Button size="sm" variant="outline" icon={X} onClick={() => moderate.mutate({ id: r.id, status: 'REJECTED' })}>{t('Refuser', 'Reject')}</Button>}
                      <Button size="icon" variant="ghost" icon={MessageSquareReply} aria-label={t('Répondre', 'Reply')} onClick={() => { setReplying(r); setReply(r.reply ?? ''); }} />
                      <Button size="icon" variant="ghost" icon={Trash2} className="text-bad" aria-label={t('Supprimer', 'Delete')} onClick={async () => { if (await confirm({ title: t('Supprimer cet avis ?', 'Delete this review?'), danger: true })) remove.mutate(r.id); }} />
                    </div>
                  </footer>
                </motion.article>
              ))}
            </div>
            <Pagination page={data.page} pageCount={data.pageCount} total={data.total} onPage={setPage} />
          </>
        )}
      </div>
      <Modal open={!!zoom} onClose={() => setZoom(null)} size="lg">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {zoom && <img src={zoom} alt="" className="mx-auto max-h-[75vh] w-auto rounded-2xl" />}
      </Modal>
      <Modal open={!!replying} onClose={() => setReplying(null)} title={t('Répondre à la cliente', 'Reply to the customer')} footer={<><Button variant="outline" onClick={() => setReplying(null)}>{t('Annuler', 'Cancel')}</Button><Button loading={moderate.isPending} onClick={() => replying && moderate.mutate({ id: replying.id, status: replying.status, reply })}>{t('Publier la réponse', 'Post reply')}</Button></>}>
        <Field label={t('Votre réponse (publique)', 'Your reply (public)')}><Textarea rows={4} value={reply} onChange={(e) => setReply(e.target.value)} maxLength={2000} /></Field>
      </Modal>
    </>
  );
}
