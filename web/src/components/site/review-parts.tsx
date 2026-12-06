'use client';

import Link from 'next/link';
import { useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { BadgeCheck, Camera, Loader2, MessageSquareHeart, Star, X } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import type { MyReview, ProductDetail, Review } from '@/lib/shop-types';
import type { Paged } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/form';
import { Pagination } from '@/components/ui/layout-bits';
import { useToast } from '@/components/ui/toast';
import { Stars } from './product-card';

/** Sélecteur d'étoiles interactif */
export function StarInput({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const { t } = useI18n();
  const [hover, setHover] = useState(0);
  return (
    <div className="inline-flex gap-1" role="radiogroup" aria-label={t('Note', 'Rating')}>
      {[1, 2, 3, 4, 5].map((n) => (
        <motion.button key={n} type="button" role="radio" aria-checked={value === n} whileTap={{ scale: 0.8 }} onMouseEnter={() => setHover(n)} onMouseLeave={() => setHover(0)} onClick={() => onChange(n)} className="p-0.5" aria-label={`${n}/5`}>
          <Star className={cx('h-8 w-8 transition-colors', n <= (hover || value) ? 'fill-primary text-primary' : 'text-line')} />
        </motion.button>
      ))}
    </div>
  );
}

function PhotoLightbox({ urls, index, onClose }: { urls: string[]; index: number; onClose: () => void }) {
  const [i, setI] = useState(index);
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[90] flex items-center justify-center bg-black/90 p-4" onClick={onClose}>
      <button type="button" onClick={onClose} className="absolute right-4 top-4 rounded-full bg-white/10 p-2.5 text-white" aria-label="Fermer">
        <X className="h-5 w-5" />
      </button>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={urls[i]} alt="" className="max-h-[85vh] max-w-full rounded-2xl object-contain" onClick={(e) => e.stopPropagation()} />
      {urls.length > 1 && (
        <div className="absolute bottom-6 flex gap-2" onClick={(e) => e.stopPropagation()}>
          {urls.map((_, k) => (
            <button key={k} type="button" onClick={() => setI(k)} className={cx('h-2.5 w-2.5 rounded-full', k === i ? 'bg-white' : 'bg-white/40')} aria-label={`${k + 1}`} />
          ))}
        </div>
      )}
    </motion.div>
  );
}

function ReviewForm({ product, existing, onDone }: { product: ProductDetail; existing: MyReview['review']; onDone: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const [rating, setRating] = useState(existing?.rating ?? 0);
  const [title, setTitle] = useState(existing?.title ?? '');
  const [body, setBody] = useState(existing?.body ?? '');
  const [photos, setPhotos] = useState<string[]>(existing?.mediaUrls ?? []);
  const [uploading, setUploading] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    const room = 4 - photos.length;
    if (room <= 0) return toast.warning(t('4 photos maximum', '4 photos maximum'));
    const form = new FormData();
    Array.from(files).slice(0, room).forEach((f) => form.append('files', f));
    setUploading(true);
    try {
      const res = await api.upload<{ id: string; url: string }[]>('/catalog/reviews/photos', form);
      setPhotos((p) => [...p, ...res.map((r) => r.url)].slice(0, 4));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setUploading(false);
      if (input.current) input.current.value = '';
    }
  };

  const save = useMutation({
    mutationFn: () => api.post(`/catalog/products/${product.id}/reviews`, { rating, title: title.trim() || undefined, body: body.trim(), mediaUrls: photos }),
    onSuccess: () => {
      toast.success(t('Merci ! Votre avis sera publié après modération.', 'Thank you! Your review will be published after moderation.'));
      onDone();
    },
    onError: (e) => toast.error(e),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!rating) return toast.warning(t('Choisissez une note', 'Pick a rating'));
    save.mutate();
  };

  return (
    <motion.form initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} onSubmit={submit} className="card-soft space-y-4 p-5">
      <div>
        <p className="label">{t('Votre note', 'Your rating')}</p>
        <StarInput value={rating} onChange={setRating} />
      </div>
      <Field label={t('Titre (facultatif)', 'Title (optional)')}>
        <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
      </Field>
      <Field label={t('Votre avis', 'Your review')} required>
        <Textarea required rows={4} value={body} onChange={(e) => setBody(e.target.value)} maxLength={3000} placeholder={t('Texture, odeur, résultat sur vos cheveux…', 'Texture, scent, results on your hair…')} />
      </Field>
      <div>
        <p className="label">{t('Photos (jusqu’à 4)', 'Photos (up to 4)')}</p>
        <div className="flex flex-wrap gap-2">
          {photos.map((u) => (
            <div key={u} className="relative h-20 w-20 overflow-hidden rounded-2xl bg-soft">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={u} alt="" className="h-full w-full object-cover" />
              <button type="button" onClick={() => setPhotos((p) => p.filter((x) => x !== u))} className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-black/60 text-white" aria-label={t('Retirer', 'Remove')}>
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
          {photos.length < 4 && (
            <button type="button" onClick={() => input.current?.click()} disabled={uploading} className="grid h-20 w-20 place-items-center rounded-2xl border border-dashed border-line text-muted transition hover:border-primary hover:text-primary">
              {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Camera className="h-5 w-5" />}
            </button>
          )}
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/heic" multiple hidden onChange={(e) => upload(e.target.files)} />
        </div>
      </div>
      <Button type="submit" loading={save.isPending}>
        {existing ? t('Mettre à jour mon avis', 'Update my review') : t('Publier mon avis', 'Post my review')}
      </Button>
    </motion.form>
  );
}

/** Avis clientes : synthèse, liste avec photos, formulaire pour les acheteuses */
export function ReviewsSection({ product }: { product: ProductDetail }) {
  const { t, date } = useI18n();
  const { status } = useAuth();
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [writing, setWriting] = useState(false);
  const [lightbox, setLightbox] = useState<{ urls: string[]; i: number } | null>(null);

  const reviews = useQuery({ queryKey: ['reviews', product.id, page], queryFn: () => api.get<Paged<Review>>(`/catalog/products/${product.id}/reviews`, { page, pageSize: 6 }), placeholderData: (p) => p });
  const mine = useQuery({ queryKey: ['my-review', product.id], queryFn: () => api.get<MyReview>(`/catalog/products/${product.id}/my-review`), enabled: status === 'authenticated' });
  const total = product.reviewCount;
  const maxBar = Math.max(1, ...Object.values(product.ratingBreakdown));

  return (
    <section id="avis" className="scroll-mt-24">
      <h2 className="mb-6 font-heading text-2xl font-semibold sm:text-3xl">{t('Avis des clientes', 'Customer reviews')}</h2>
      <div className="grid gap-8 lg:grid-cols-[18rem_1fr]">
        <div className="space-y-5">
          <div className="card-soft p-5 text-center">
            <p className="font-heading text-5xl font-semibold">{total ? product.averageRating.toFixed(1) : '—'}</p>
            <div className="mt-2 flex justify-center">
              <Stars value={product.averageRating} size="h-5 w-5" />
            </div>
            <p className="mt-1 text-sm text-muted">{t(`${total} avis`, `${total} review(s)`)}</p>
            <div className="mt-4 space-y-1.5">
              {[5, 4, 3, 2, 1].map((n) => {
                const c = product.ratingBreakdown[n] ?? 0;
                return (
                  <div key={n} className="flex items-center gap-2 text-xs">
                    <span className="w-3 text-right">{n}</span>
                    <Star className="h-3 w-3 fill-primary text-primary" />
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-canvas">
                      <motion.div className="h-full rounded-full bg-primary" initial={{ width: 0 }} whileInView={{ width: `${(c / maxBar) * 100}%` }} viewport={{ once: true }} transition={{ duration: 0.7 }} />
                    </div>
                    <span className="w-5 text-muted">{c}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {status !== 'authenticated' ? (
            <Link href={`/connexion?next=${encodeURIComponent(`/boutique/${product.slug}#avis`)}`} className="btn btn-outline w-full">
              <MessageSquareHeart className="h-4 w-4" />
              {t('Se connecter pour donner son avis', 'Sign in to leave a review')}
            </Link>
          ) : mine.data?.eligible ? (
            <Button variant={writing ? 'ghost' : 'outline'} className="w-full" icon={MessageSquareHeart} onClick={() => setWriting((w) => !w)}>
              {writing ? t('Annuler', 'Cancel') : mine.data.review ? t('Modifier mon avis', 'Edit my review') : t('Donner mon avis', 'Leave a review')}
            </Button>
          ) : (
            mine.data && <p className="rounded-2xl bg-soft p-3 text-center text-xs text-muted">{t('Les avis sont réservés aux clientes ayant acheté ce produit.', 'Reviews are reserved for customers who bought this product.')}</p>
          )}
          {mine.data?.review && !writing && (
            <p className="rounded-2xl bg-soft p-3 text-center text-xs text-muted">
              {mine.data.review.status === 'PENDING' ? t('Votre avis est en cours de modération.', 'Your review is awaiting moderation.') : mine.data.review.status === 'REJECTED' ? t("Votre avis n'a pas été retenu.", 'Your review was not approved.') : t('Votre avis est publié. Merci !', 'Your review is live. Thank you!')}
            </p>
          )}
        </div>

        <div className="space-y-4">
          <AnimatePresence>
            {writing && mine.data?.eligible && (
              <ReviewForm
                product={product}
                existing={mine.data.review}
                onDone={() => {
                  setWriting(false);
                  qc.invalidateQueries({ queryKey: ['my-review', product.id] });
                  qc.invalidateQueries({ queryKey: ['reviews', product.id] });
                }}
              />
            )}
          </AnimatePresence>

          {!reviews.data?.items.length ? (
            <p className="card p-8 text-center text-muted">{t('Soyez la première à donner votre avis.', 'Be the first to leave a review.')}</p>
          ) : (
            <>
              {reviews.data.items.map((r, i) => (
                <motion.article key={r.id} initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.05 }} className="card p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Stars value={r.rating} />
                      {r.verifiedPurchase && (
                        <span className="inline-flex items-center gap-1 text-xs text-ok">
                          <BadgeCheck className="h-3.5 w-3.5" />
                          {t('Achat vérifié', 'Verified purchase')}
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-muted">{date(r.createdAt)}</span>
                  </div>
                  {r.title && <h4 className="mt-2 font-semibold">{r.title}</h4>}
                  <p className="mt-1.5 whitespace-pre-line text-[0.95rem] leading-relaxed text-muted">{r.body}</p>
                  {!!r.mediaUrls?.length && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {r.mediaUrls.map((u, k) => (
                        <button key={u} type="button" onClick={() => setLightbox({ urls: r.mediaUrls, i: k })} className="h-20 w-20 overflow-hidden rounded-2xl bg-soft transition hover:scale-105">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={u} alt={t('Photo de cliente', 'Customer photo')} className="h-full w-full object-cover" loading="lazy" />
                        </button>
                      ))}
                    </div>
                  )}
                  <p className="mt-3 text-sm font-medium">{r.author}</p>
                  {r.reply && (
                    <div className="mt-3 rounded-2xl bg-soft p-3 text-sm">
                      <p className="mb-0.5 text-xs font-semibold text-primary">{t('Réponse de la boutique', 'Reply from the shop')}</p>
                      {r.reply}
                    </div>
                  )}
                </motion.article>
              ))}
              {reviews.data.pageCount > 1 && <Pagination page={reviews.data.page} pageCount={reviews.data.pageCount} total={reviews.data.total} onPage={setPage} />}
            </>
          )}
        </div>
      </div>
      <AnimatePresence>{lightbox && <PhotoLightbox urls={lightbox.urls} index={lightbox.i} onClose={() => setLightbox(null)} />}</AnimatePresence>
    </section>
  );
}
