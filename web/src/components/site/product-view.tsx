'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, Check, ChevronLeft, ChevronRight, Heart, Leaf, Maximize2, Minus, Plus, Share2, ShoppingBag, Truck } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useCart } from '@/lib/cart';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useSite } from '@/lib/theme';
import type { ProductDetail } from '@/lib/shop-types';
import { Badge, ErrorState, PageLoader } from '@/components/ui/feedback';
import { Modal } from '@/components/ui/overlay';
import { Tabs } from '@/components/ui/layout-bits';
import { useToast } from '@/components/ui/toast';
import { Picture } from './picture';
import { ProductCardView, Stars } from './product-card';
import { ReviewsSection } from './review-parts';
import { useJsonLd, usePageMeta } from './use-page-meta';
import { useWishlist } from './wishlist';
import { ResellerPrice, useResellerQuote } from './reseller/reseller-price';
import { Reveal, SafeHtml } from './parts';
import { Button } from '@/components/ui/button';

function Gallery({ product }: { product: ProductDetail }) {
  const { L } = useI18n();
  const [i, setI] = useState(0);
  const [dir, setDir] = useState(1);
  const [zoom, setZoom] = useState(false);
  const images = product.images;
  const go = (n: number) => {
    setDir(n > i ? 1 : -1);
    setI((n + images.length) % images.length);
  };
  if (!images.length) return <div className="h-[38dvh] min-h-[240px] rounded-[var(--r-card)] bg-soft sm:h-auto sm:min-h-0 sm:aspect-[4/5]" />;
  return (
    <div className="min-w-0 space-y-3 lg:sticky lg:top-24">
      <div className="relative h-[38dvh] min-h-[240px] w-full overflow-hidden rounded-[var(--r-card)] bg-soft sm:h-auto sm:min-h-0 sm:aspect-[4/5]">
        <AnimatePresence initial={false} custom={dir} mode="popLayout">
          <motion.div
            key={i}
            custom={dir}
            initial={{ opacity: 0, x: dir * 60 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: dir * -60 }}
            transition={{ duration: 0.35 }}
            drag={images.length > 1 ? 'x' : false}
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.25}
            onDragEnd={(_, info) => {
              if (info.offset.x < -60) go(i + 1);
              else if (info.offset.x > 60) go(i - 1);
            }}
            className="absolute inset-0"
          >
            <Picture image={images[i]} alt={L(images[i].alt) || L(product.name)} fit="contain" priority sizes="(min-width:1024px) 50vw, 100vw" className="pointer-events-none h-full w-full" />
          </motion.div>
        </AnimatePresence>
        <button type="button" onClick={() => setZoom(true)} className="absolute right-3 top-3 z-10 grid h-10 w-10 place-items-center rounded-full bg-canvas/90 shadow backdrop-blur transition hover:scale-105" aria-label="Agrandir la photo">
          <Maximize2 className="h-[1.05rem] w-[1.05rem]" />
        </button>
        {images.length > 1 && (
          <>
            <button type="button" onClick={() => go(i - 1)} className="absolute left-3 top-1/2 hidden -translate-y-1/2 rounded-full bg-canvas/90 p-2 shadow backdrop-blur sm:block" aria-label="←">
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button type="button" onClick={() => go(i + 1)} className="absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-full bg-canvas/90 p-2 shadow backdrop-blur sm:block" aria-label="→">
              <ChevronRight className="h-5 w-5" />
            </button>
            <div className="absolute inset-x-0 bottom-3 flex justify-center gap-1.5 sm:hidden">
              {images.map((_, k) => (
                <span key={k} className={cx('h-1.5 rounded-full transition-all', k === i ? 'w-5 bg-primary' : 'w-1.5 bg-canvas/80')} />
              ))}
            </div>
          </>
        )}
      </div>
      {images.length > 1 && (
        <div className="hidden gap-2 sm:flex">
          {images.map((img, k) => (
            <button key={img.id} type="button" onClick={() => go(k)} className={cx('h-20 w-16 overflow-hidden rounded-xl border-2 transition', k === i ? 'border-primary' : 'border-transparent opacity-70 hover:opacity-100')}>
              <Picture image={img} alt="" fit="contain" className="h-full w-full" sizes="64px" />
            </button>
          ))}
        </div>
      )}
      <Modal open={zoom} onClose={() => setZoom(false)} title={L(product.name)} size="lg">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={images[i].jpegUrl ?? images[i].url ?? ''} alt={L(images[i].alt) || L(product.name)} className="mx-auto mb-3 max-h-[72dvh] w-auto max-w-full rounded-2xl object-contain" />
      </Modal>
    </div>
  );
}

function StockAlert({ variantId }: { variantId: string }) {
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const [email, setEmail] = useState(user?.email ?? '');
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (user?.email) setEmail(user.email);
  }, [user?.email]);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    try {
      await api.post(`/catalog/variants/${variantId}/stock-alert`, { email, locale });
      setDone(true);
    } catch (x) {
      setErr(errorMessage(x));
    }
  };
  if (done)
    return (
      <p className="flex items-center gap-2 rounded-2xl bg-soft p-4 text-sm">
        <Check className="h-4 w-4 text-ok" />
        {t('C’est noté ! Vous serez prévenue dès le retour en stock.', 'Noted! We will let you know when it is back.')}
      </p>
    );
  return (
    <form onSubmit={submit} className="card-soft space-y-2 p-4">
      <p className="flex items-center gap-2 text-sm font-medium">
        <Bell className="h-4 w-4 text-primary" />
        {t('Me prévenir du retour en stock', 'Notify me when back in stock')}
      </p>
      <div className="flex gap-2">
        <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t('Votre e-mail', 'Your email')} className="input flex-1" />
        <Button type="submit">{t('Me prévenir', 'Notify me')}</Button>
      </div>
      {err && <p className="text-sm text-bad">{err}</p>}
    </form>
  );
}

export function ProductView({ slug }: { slug: string }) {
  const { t, L, money, locale } = useI18n();
  const toast = useToast();
  const site = useSite();
  const cart = useCart();
  const wish = useWishlist();
  const [variantId, setVariantId] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const [adding, setAdding] = useState(false);
  const [tab, setTab] = useState('description');

  const { data: p, isLoading, isError, refetch } = useQuery({ queryKey: ['product', slug, locale], queryFn: () => api.get<ProductDetail>(`/catalog/products/${slug}`), retry: false });

  const variant = useMemo(() => p?.variants.find((v) => v.id === variantId) ?? p?.variants.find((v) => v.isDefault && v.inStock) ?? p?.variants.find((v) => v.inStock) ?? p?.variants[0], [p, variantId]);
  const quote = useResellerQuote(variant?.id ?? '', variant?.priceCents ?? 0, qty);
  const unitLimit = Math.min(variant?.stockLeft ?? Infinity, cart.cart?.maxPerLine ?? 20);

  const title = p ? L(p.seo?.title) || L(p.name) : undefined;
  const desc = p ? L(p.seo?.description) || L(p.shortDescription) : undefined;
  usePageMeta(title, desc, p?.images[0]?.jpegUrl ?? p?.images[0]?.url ?? null);
  const jsonLd = useMemo(
    () =>
      p && variant
        ? {
            '@context': 'https://schema.org',
            '@type': 'Product',
            name: L(p.name),
            description: L(p.shortDescription),
            image: p.images.map((i) => i.jpegUrl ?? i.url),
            sku: variant.sku ?? undefined,
            ...(p.reviewCount > 0 ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: p.averageRating, reviewCount: p.reviewCount } } : {}),
            offers: { '@type': 'Offer', priceCurrency: site?.tenant.currency ?? 'EUR', price: (variant.priceCents / 100).toFixed(2), availability: variant.inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock' },
          }
        : null,
    [p, variant, site?.tenant.currency, L],
  );
  useJsonLd(jsonLd);

  if (isLoading) return <PageLoader />;
  if (isError || !p || !variant)
    return (
      <div className="mx-auto max-w-xl px-4 py-20">
        <ErrorState message={t('Ce produit est introuvable.', 'This product could not be found.')} onRetry={() => refetch()} />
        <p className="mt-6 text-center">
          <Link href="/boutique" className="btn btn-outline">
            {t('Retour à la boutique', 'Back to the shop')}
          </Link>
        </p>
      </div>
    );

  const add = async () => {
    setAdding(true);
    try {
      const r = await cart.add(variant.id, qty);
      if (r.capped) toast.info(t(`Quantité limitée à ${r.quantity} (stock disponible).`, `Quantity limited to ${r.quantity} (available stock).`));
      setAdded(true);
      setTimeout(() => setAdded(false), 1800);
      cart.openDrawer();
    } catch (e) {
      toast.error(e);
    } finally {
      setAdding(false);
    }
  };

  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: L(p.name), url });
      else {
        await navigator.clipboard.writeText(url);
        toast.success(t('Lien copié', 'Link copied'));
      }
    } catch {
      /* partage annulé */
    }
  };

  const tabs = [
    { key: 'description', label: t('Description', 'Description'), html: L(p.description) },
    { key: 'benefits', label: t('Bienfaits', 'Benefits'), html: L(p.benefits) },
    { key: 'usage', label: t('Conseils d’utilisation', 'How to use'), html: L(p.usage) },
    { key: 'inci', label: t('Composition', 'Ingredients'), html: p.inci ? `<p>${p.inci}</p>` : '' },
    { key: 'precautions', label: t('Précautions', 'Precautions'), html: L(p.precautions) },
  ].filter((x) => x.html);
  const activeTab = tabs.find((x) => x.key === tab) ?? tabs[0];
  const variantLabel = (v: ProductDetail['variants'][number]) => [L(v.name), v.volume].filter(Boolean).join(' · ') || t('Standard', 'Standard');
  const hasDiscount = variant.compareAtCents && variant.compareAtCents > variant.priceCents;
  const canBuy = variant.inStock && site?.tenant.modules.shop !== false && !site?.vacation?.enabled;

  return (
    <div className="mx-auto max-w-7xl px-4 py-3 pb-28 sm:px-6 sm:py-10 lg:pb-10">
      <nav className="mb-3 flex flex-wrap items-center gap-1.5 text-xs text-muted sm:mb-5 sm:text-sm" aria-label="Fil d’Ariane">
        <Link href="/" className="hover:text-primary">{t('Accueil', 'Home')}</Link>
        <span>/</span>
        <Link href="/boutique" className="hover:text-primary">{t('Boutique', 'Shop')}</Link>
        {p.categories[0] && (
          <>
            <span>/</span>
            <Link href={`/boutique/categorie/${p.categories[0].slug}`} className="hover:text-primary">{L(p.categories[0].name)}</Link>
          </>
        )}
      </nav>

      <div className="grid grid-cols-1 gap-4 sm:gap-8 lg:grid-cols-2 lg:gap-14">
        <Gallery product={p} />

        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap gap-2 sm:mb-3">
            {p.isNew && <Badge tone="primary">{t('Nouveau', 'New')}</Badge>}
            {p.badges.includes('BESTSELLER') && <Badge tone="success">{t('Best-seller', 'Best seller')}</Badge>}
            {p.badges.includes('LIMITED') && <Badge tone="warning">{t('Édition limitée', 'Limited edition')}</Badge>}
            {p.labels.map((l) => (
              <Badge key={l} tone="neutral" className="capitalize"><Leaf className="mr-1 h-3 w-3" />{l}</Badge>
            ))}
          </div>
          <h1 className="break-words font-heading text-[1.6rem] font-semibold leading-tight sm:text-4xl">{L(p.name)}</h1>
          {p.subtitle && <p className="mt-1 text-[0.95rem] text-muted sm:mt-1.5 sm:text-lg">{L(p.subtitle)}</p>}
          {p.reviewCount > 0 && (
            <a href="#avis" className="mt-2 inline-flex sm:mt-3 items-center gap-2 text-sm text-muted hover:text-primary">
              <Stars value={p.averageRating} size="h-4 w-4" />
              <span>{p.averageRating.toFixed(1)} · {t(`${p.reviewCount} avis`, `${p.reviewCount} review(s)`)}</span>
            </a>
          )}

          <div className="mt-3 flex items-baseline gap-3 sm:mt-5">
            <motion.span key={variant.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="text-2xl font-semibold text-primary sm:text-3xl">{money(variant.priceCents)}</motion.span>
            {hasDiscount && <span className="text-lg text-muted line-through">{money(variant.compareAtCents)}</span>}
          </div>
          <ResellerPrice variantId={variant.id} priceCents={variant.priceCents} qty={qty} />
          {p.shortDescription && <p className="mt-2 text-[0.92rem] leading-relaxed text-muted sm:mt-4 sm:text-base">{L(p.shortDescription)}</p>}

          {p.variants.length > 1 && (
            <div className="mt-4 sm:mt-6">
              <p className="label">{t('Format', 'Size')}</p>
              <div className="flex flex-wrap gap-2">
                {p.variants.map((v) => {
                  const on = v.id === variant.id;
                  return (
                    <button key={v.id} type="button" onClick={() => { setVariantId(v.id); setQty(1); }} aria-pressed={on} className={cx('relative rounded-2xl border px-4 py-2.5 text-left text-sm transition', on ? 'border-primary bg-primary/10 font-medium' : 'border-line hover:border-primary', !v.inStock && 'opacity-60')}>
                      <span className="block">{variantLabel(v)}</span>
                      <span className="text-xs text-muted">{v.inStock ? money(v.priceCents) : t('Épuisé', 'Sold out')}</span>
                      {on && <motion.span layoutId="variant-ring" className="absolute inset-0 rounded-2xl ring-2 ring-primary" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {variant.inStock ? (
            <>
              {variant.lowStock && <p className="mt-4 text-sm font-medium text-warn">{t(`Plus que ${variant.stockLeft} en stock — dépêchez-vous !`, `Only ${variant.stockLeft} left — hurry!`)}</p>}
              <div className="mt-4 flex items-center gap-2 sm:mt-6 sm:gap-3">
                <div className="inline-flex shrink-0 items-center rounded-full border border-line">
                  <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} className="grid h-11 w-10 place-items-center rounded-full hover:bg-soft sm:h-12 sm:w-12" aria-label={t('Diminuer', 'Decrease')}><Minus className="h-4 w-4" /></button>
                  <input
                    value={qty}
                    onChange={(e) => setQty(Math.max(1, Math.min(unitLimit, Number(e.target.value.replace(/\D/g, '')) || 1)))}
                    onFocus={(e) => e.target.select()}
                    inputMode="numeric"
                    aria-label={t('Quantité', 'Quantity')}
                    className="w-9 bg-transparent text-center font-medium tabular-nums outline-none sm:w-10"
                  />
                  <button type="button" onClick={() => setQty((q) => Math.min(unitLimit, q + 1))} className="grid h-11 w-10 place-items-center rounded-full hover:bg-soft sm:h-12 sm:w-12" aria-label={t('Augmenter', 'Increase')}><Plus className="h-4 w-4" /></button>
                </div>
                <Button onClick={add} loading={adding} disabled={!canBuy} className="!h-11 min-w-0 flex-1 !px-3 text-[0.92rem] sm:!h-12 sm:!text-base" icon={added ? Check : ShoppingBag}>
                  {added ? t('Ajouté !', 'Added!') : t('Ajouter au panier', 'Add to cart')}
                </Button>
                <button type="button" onClick={() => wish.toggle(p.id)} aria-pressed={wish.has(p.id)} aria-label={t('Favoris', 'Favourites')} className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line transition hover:border-primary sm:h-12 sm:w-12">
                  <Heart className={cx('h-5 w-5', wish.has(p.id) && 'fill-primary text-primary')} />
                </button>
              </div>
              {site?.vacation?.enabled && <p className="mt-3 text-sm text-warn">{t('Les commandes sont momentanément suspendues.', 'Orders are temporarily paused.')}</p>}
            </>
          ) : (
            <div className="mt-6 space-y-3">
              <Badge tone="danger">{t('Épuisé', 'Sold out')}</Badge>
              <StockAlert variantId={variant.id} />
            </div>
          )}

          <ul className="mt-4 grid gap-1.5 text-[0.82rem] text-muted sm:mt-6 sm:gap-2 sm:text-sm sm:grid-cols-2">
            <li className="flex items-center gap-2"><Truck className="h-4 w-4 text-primary" />{t('Expédition sous 48 h ouvrées', 'Ships within 2 business days')}</li>
            <li className="flex items-center gap-2"><Check className="h-4 w-4 text-primary" />{t(`Retours sous ${site?.shop.returnPolicyDays ?? 14} jours`, `${site?.shop.returnPolicyDays ?? 14}-day returns`)}</li>
          </ul>
          <button type="button" onClick={share} className="mt-4 inline-flex items-center gap-2 text-sm text-muted hover:text-primary">
            <Share2 className="h-4 w-4" />{t('Partager', 'Share')}
          </button>

          {p.type === 'KIT' && !!p.kitItems.length && (
            <div className="card-soft mt-6 p-4">
              <p className="mb-2 text-sm font-semibold">{t('Ce coffret contient', 'This set includes')}</p>
              <ul className="space-y-1 text-sm">
                {p.kitItems.map((k) => (
                  <li key={k.variantId}>
                    {k.quantity} × <Link href={`/boutique/${k.product.slug}`} className="text-primary hover:underline">{L(k.product.name)}</Link>
                    {k.variantName && <span className="text-muted"> — {L(k.variantName)}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {!!tabs.length && activeTab && (
            <div className="mt-6 min-w-0 sm:mt-8">
              <Tabs tabs={tabs.map((x) => ({ key: x.key, label: x.label }))} value={activeTab.key} onChange={setTab} />
              <AnimatePresence mode="wait">
                <motion.div key={activeTab.key} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="pt-5">
                  <SafeHtml html={/<[a-z][\s\S]*>/i.test(activeTab.html) ? activeTab.html : `<p>${activeTab.html.replace(/\n/g, '<br/>')}</p>`} className="break-words text-[0.95rem] text-muted [&_img]:max-w-full [&_table]:block [&_table]:max-w-full [&_table]:overflow-x-auto" />
                  {activeTab.key === 'precautions' && p.cosmetic.paoMonths && <p className="mt-3 text-sm text-muted">{t(`À utiliser dans les ${p.cosmetic.paoMonths} mois après ouverture.`, `Use within ${p.cosmetic.paoMonths} months of opening.`)}</p>}
                </motion.div>
              </AnimatePresence>
            </div>
          )}
        </div>
      </div>

      <div className="mt-16 sm:mt-24">
        <ReviewsSection product={p} />
      </div>

      {!!p.complementary.length && (
        <section className="mt-16 sm:mt-24">
          <Reveal>
            <h2 className="mb-6 font-heading text-2xl font-semibold sm:text-3xl">{t('Complétez votre rituel', 'Complete your routine')}</h2>
          </Reveal>
          <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
            {p.complementary.slice(0, 4).map((c, i) => (
              <ProductCardView key={c.id} product={c} index={i} />
            ))}
          </div>
        </section>
      )}

      {/* Barre d'achat mobile */}
      {canBuy && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-canvas/95 p-3 backdrop-blur lg:hidden" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
          <div className="mx-auto flex max-w-xl items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs text-muted">{L(p.name)}</p>
              <p className="font-semibold text-primary">{money((quote?.active && quote.unitCents != null ? quote.unitCents : variant.priceCents) * qty)}{quote?.active && quote.unitCents != null && <span className="ml-1.5 text-xs font-medium text-ok">{t('prix vendeur', 'trade price')}</span>}</p>
            </div>
            <Button onClick={add} loading={adding} className="ml-auto shrink-0 !px-5" icon={added ? Check : ShoppingBag}>
              {added ? t('Ajouté !', 'Added!') : t('Ajouter', 'Add')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
