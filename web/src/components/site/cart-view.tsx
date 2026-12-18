'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, ArrowRight, BadgePercent, ShieldCheck, ShoppingBag, Tag, Trash2, X } from 'lucide-react';
import { useCart } from '@/lib/cart';
import { errorMessage } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useSite } from '@/lib/theme';
import type { CartView } from '@/lib/shop-types';
import { Button } from '@/components/ui/button';
import { EmptyState, PageLoader } from '@/components/ui/feedback';
import { useToast } from '@/components/ui/toast';
import { FreeShippingBar, QuantityStepper } from './cart-drawer';
import { Picture } from './picture';
import { ResellerBar } from './reseller/reseller-bar';
import { usePageMeta } from './use-page-meta';

export function PromoBox({ cart }: { cart: CartView }) {
  const { t, money } = useI18n();
  const { applyPromo, removePromo } = useCart();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    setError(null);
    setLoading(true);
    try {
      await applyPromo(code.trim());
      setCode('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  // Tarif revendeur en cours : le code promo ne se cumule pas (réglable par l'admin)
  if (cart.reseller?.active && !cart.reseller.allowPromoCodes)
    return (
      <p className="flex items-center gap-2 text-sm text-muted">
        <BadgePercent className="h-4 w-4 shrink-0 text-primary" />
        {t('Votre tarif revendeur est appliqué : les codes promo ne se cumulent pas.', 'Your trade price applies: promo codes cannot be combined.')}
      </p>
    );

  if (cart.promo)
    return (
      <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} className="flex items-center justify-between gap-3 rounded-2xl border border-ok/40 bg-ok/10 px-4 py-3 text-sm">
        <span className="flex items-center gap-2">
          <BadgePercent className="h-4 w-4 text-ok" />
          <span>
            <strong>{cart.promo.code}</strong> · −{money(cart.discountCents - (cart.reseller?.discountCents ?? 0))}
            {cart.freeShipping && <span className="ml-1 text-muted">({t('livraison offerte', 'free shipping')})</span>}
          </span>
        </span>
        <button type="button" onClick={() => removePromo()} className="rounded-full p-1 hover:bg-ok/20" aria-label={t('Retirer le code', 'Remove code')}>
          <X className="h-4 w-4" />
        </button>
      </motion.div>
    );

  return (
    <form onSubmit={submit}>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Tag className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder={t('Code promo', 'Promo code')} className="input pl-10 uppercase" aria-label={t('Code promo', 'Promo code')} />
        </div>
        <Button type="submit" variant="outline" loading={loading} disabled={!code.trim()}>
          {t('Appliquer', 'Apply')}
        </Button>
      </div>
      {(error || cart.promoError) && <p className="mt-2 text-sm text-bad">{error ?? cart.promoError}</p>}
    </form>
  );
}

export function OrderSummary({ cart, action, shippingCents, label }: { cart: CartView; action?: React.ReactNode; shippingCents?: number | null; label?: string }) {
  const { t, L, money } = useI18n();
  const total = cart.subtotalAfterDiscountCents + (shippingCents ?? 0);
  return (
    <div className="card space-y-4 p-5 sm:p-6">
      <h2 className="font-heading text-xl font-semibold">{label ?? t('Récapitulatif', 'Summary')}</h2>
      <dl className="space-y-2.5 text-sm">
        <div className="flex justify-between">
          <dt className="text-muted">{t('Sous-total', 'Subtotal')}</dt>
          <dd>{money(cart.subtotalCents)}</dd>
        </div>
        {!!cart.reseller && cart.reseller.discountCents - (cart.reseller.tierDiscountCents ?? 0) > 0 && (
          <div className="flex justify-between text-ok">
            <dt>{t('Prix vendeur appliqué', 'Trade price applied')}</dt>
            <dd>−{money(cart.reseller.discountCents - (cart.reseller.tierDiscountCents ?? 0))}</dd>
          </div>
        )}
        {!!cart.reseller?.tierDiscountCents && (
          <div className="flex justify-between text-ok">
            <dt>{cart.reseller.tierName ? L(cart.reseller.tierName) : t('Palier', 'Tier')} (+{cart.reseller.tierPercent} %)</dt>
            <dd>−{money(cart.reseller.tierDiscountCents)}</dd>
          </div>
        )}
        {cart.discountCents - (cart.reseller?.discountCents ?? 0) > 0 && (
          <div className="flex justify-between text-ok">
            <dt>{t('Réduction', 'Discount')}</dt>
            <dd>−{money(cart.discountCents - (cart.reseller?.discountCents ?? 0))}</dd>
          </div>
        )}
        <div className="flex justify-between">
          <dt className="text-muted">{t('Livraison', 'Shipping')}</dt>
          <dd>{shippingCents == null ? <span className="text-muted">{t('Calculée à l’étape suivante', 'Calculated next step')}</span> : shippingCents === 0 ? <span className="text-ok">{t('Offerte', 'Free')}</span> : money(shippingCents)}</dd>
        </div>
      </dl>
      <div className="flex items-baseline justify-between border-t border-line pt-4">
        <span className="font-semibold">{t('Total TTC', 'Total')}</span>
        <motion.span key={total} initial={{ scale: 1.1 }} animate={{ scale: 1 }} className="text-2xl font-semibold text-primary">
          {money(total)}
        </motion.span>
      </div>
      {action}
      <p className="flex items-center justify-center gap-2 text-xs text-muted">
        <ShieldCheck className="h-4 w-4" />
        {t('Paiement 100 % sécurisé', '100% secure payment')}
      </p>
    </div>
  );
}

export function CartView() {
  const { t, L, money } = useI18n();
  const toast = useToast();
  const site = useSite();
  const { cart, loading, setQuantity, remove, busy } = useCart();
  usePageMeta(t('Mon panier', 'My cart'));

  const change = async (variantId: string, q: number) => {
    try {
      if (q <= 0) await remove(variantId);
      else await setQuantity(variantId, q);
    } catch (e) {
      toast.error(e);
    }
  };

  if (loading && !cart) return <PageLoader />;
  const lines = cart?.lines ?? [];
  const min = site?.checkout.minOrderCents ?? 0;
  const belowMin = !!cart && min > 0 && cart.subtotalAfterDiscountCents < min;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      <h1 className="mb-8 font-heading text-4xl font-semibold">{t('Mon panier', 'My cart')}</h1>
      {!cart || !lines.length ? (
        <div className="card">
          <EmptyState
            icon={ShoppingBag}
            title={t('Votre panier est vide', 'Your cart is empty')}
            text={t('Ajoutez vos soins préférés pour commencer.', 'Add your favourite care products to get started.')}
            action={
              <Link href="/boutique" className="btn btn-primary">
                {t('Découvrir la boutique', 'Browse the shop')}
              </Link>
            }
          />
        </div>
      ) : (
        <div className="grid gap-8 lg:grid-cols-[1fr_24rem]">
          <div className="space-y-4">
            <ResellerBar className="card p-4" />
            <FreeShippingBar className="card p-4" />
            {cart.hasIssues && (
              <p className="flex items-start gap-2 rounded-2xl border border-warn/40 bg-warn/10 p-4 text-sm">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warn" />
                {t('Certains articles ne sont plus disponibles en quantité suffisante. Vérifiez votre panier avant de commander.', 'Some items are no longer available in the requested quantity. Please review your cart.')}
              </p>
            )}
            <ul className="space-y-3">
              <AnimatePresence initial={false}>
                {lines.map((l) => (
                  <motion.li key={l.variantId} layout initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -50 }} className="card flex gap-4 p-3 sm:p-4">
                    <Link href={`/boutique/${l.slug}`} className="h-28 w-24 shrink-0 overflow-hidden rounded-2xl bg-soft sm:h-32 sm:w-28">
                      <Picture image={l.image} alt={L(l.name)} fit="contain" className="h-full w-full" sizes="112px" />
                    </Link>
                    <div className="flex min-w-0 flex-1 flex-col">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Link href={`/boutique/${l.slug}`} className="line-clamp-2 font-heading font-semibold leading-snug hover:text-primary">
                            {L(l.name)}
                          </Link>
                          {(l.variantName || l.volume) && <p className="text-sm text-muted">{[L(l.variantName), l.volume].filter(Boolean).join(' · ')}</p>}
                          <p className="mt-1 text-sm text-muted">{l.resellerUnitCents != null ? <><s>{money(l.unitPriceCents)}</s> <strong className="text-ok">{money(l.resellerUnitCents)}</strong></> : money(l.unitPriceCents)}</p>
                        </div>
                        <button type="button" onClick={() => change(l.variantId, 0)} className="rounded-full p-2 text-muted transition hover:bg-soft hover:text-bad" aria-label={t('Retirer', 'Remove')}>
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                      {l.issue && <p className="mt-1 text-xs font-medium text-warn">{l.issue === 'REDUCED' ? t(`Seulement ${l.available} disponible(s)`, `Only ${l.available} available`) : l.issue === 'OUT_OF_STOCK' ? t('Épuisé : à retirer pour commander', 'Out of stock: remove to checkout') : t('Indisponible : à retirer pour commander', 'Unavailable: remove to checkout')}</p>}
                      <div className="mt-auto flex items-center justify-between pt-3">
                        <QuantityStepper value={l.quantity} max={Math.min(l.available, cart.maxPerLine ?? 20)} disabled={busy} onChange={(n) => change(l.variantId, n)} />
                        <span className="font-semibold">{money(l.resellerUnitCents != null ? l.resellerUnitCents * l.quantity : l.totalCents)}</span>
                      </div>
                    </div>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          </div>

          <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
            <div className="card p-5">
              <PromoBox cart={cart} />
            </div>
            <OrderSummary
              cart={cart}
              action={
                <div className="space-y-2">
                  {belowMin && <p className="text-sm text-warn">{t(`Commande minimum : ${money(min)}`, `Minimum order: ${money(min)}`)}</p>}
                  <Link href="/commande" aria-disabled={belowMin || cart.lines.some((l) => l.issue === 'OUT_OF_STOCK' || l.issue === 'UNAVAILABLE')} className={`btn btn-primary w-full !py-3.5 !text-base ${belowMin || cart.lines.every((l) => l.issue === 'OUT_OF_STOCK' || l.issue === 'UNAVAILABLE') ? 'pointer-events-none opacity-50' : ''}`}>
                    {t('Passer la commande', 'Checkout')}
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link href="/boutique" className="btn btn-ghost w-full">
                    {t('Continuer mes achats', 'Continue shopping')}
                  </Link>
                </div>
              }
            />
          </aside>
        </div>
      )}
    </div>
  );
}
