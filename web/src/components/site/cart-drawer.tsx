'use client';

import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import { Minus, Plus, ShoppingBag, Trash2, Truck } from 'lucide-react';
import { useCart } from '@/lib/cart';
import { useI18n } from '@/lib/i18n';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { Drawer } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';
import { Picture } from './picture';
import { ResellerBar } from './reseller/reseller-bar';

/** Barre « plus que X € pour la livraison offerte » */
export function FreeShippingBar({ className }: { className?: string }) {
  const { t, money } = useI18n();
  const { cart } = useCart();
  const p = cart?.freeShippingProgress;
  if (!cart || !p || !p.thresholdCents || cart.itemCount === 0) return null;
  const pct = Math.min(100, Math.round(((p.thresholdCents - p.remainingCents) / p.thresholdCents) * 100));
  return (
    <div className={className}>
      <p className="mb-1.5 flex items-center gap-2 text-sm">
        <Truck className="h-4 w-4 text-primary" />
        {p.reached || cart.freeShipping ? <span className="font-medium text-ok">{t('Livraison offerte !', 'Free shipping unlocked!')}</span> : <span>{t(`Plus que ${money(p.remainingCents)} pour la livraison offerte`, `Only ${money(p.remainingCents)} to get free shipping`)}</span>}
      </p>
      <div className="h-2 overflow-hidden rounded-full bg-soft">
        <motion.div className="h-full rounded-full bg-primary" initial={{ width: 0 }} animate={{ width: `${p.reached || cart.freeShipping ? 100 : pct}%` }} transition={{ type: 'spring', stiffness: 80, damping: 18 }} />
      </div>
    </div>
  );
}

export function QuantityStepper({ value, max, onChange, disabled }: { value: number; max?: number; onChange: (n: number) => void; disabled?: boolean }) {
  const { t } = useI18n();
  return (
    <div className="inline-flex items-center rounded-full border border-line">
      <button type="button" disabled={disabled} onClick={() => onChange(value - 1)} className="grid h-8 w-8 place-items-center rounded-full transition hover:bg-soft disabled:opacity-50" aria-label={t('Diminuer', 'Decrease')}>
        <Minus className="h-3.5 w-3.5" />
      </button>
      {/* Saisie directe : indispensable pour les grosses quantités (revendeurs) */}
      <input
        key={value}
        defaultValue={value}
        disabled={disabled}
        inputMode="numeric"
        aria-label={t('Quantité', 'Quantity')}
        onFocus={(e) => e.target.select()}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        onBlur={(e) => {
          const n = Math.min(max ?? 999, Number(e.target.value.replace(/\D/g, '')));
          if (n >= 1 && n !== value) onChange(n);
          else e.target.value = String(value);
        }}
        className="w-9 rounded-md bg-transparent text-center text-sm font-medium tabular-nums outline-none focus:bg-soft"
      />
      <button type="button" disabled={disabled || (max != null && value >= max)} onClick={() => onChange(value + 1)} className="grid h-8 w-8 place-items-center rounded-full transition hover:bg-soft disabled:opacity-40" aria-label={t('Augmenter', 'Increase')}>
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

/** Tiroir panier : s'ouvre après chaque ajout */
export function CartDrawer() {
  const { t, L, money } = useI18n();
  const toast = useToast();
  const { cart, drawerOpen, closeDrawer, setQuantity, remove, busy } = useCart();
  const lines = cart?.lines ?? [];

  const change = async (variantId: string, quantity: number) => {
    try {
      if (quantity <= 0) await remove(variantId);
      else await setQuantity(variantId, quantity);
    } catch (e) {
      toast.error(e);
    }
  };

  return (
    <Drawer
      open={drawerOpen}
      onClose={closeDrawer}
      title={t('Mon panier', 'My cart')}
      width="max-w-md"
      footer={
        lines.length ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-base">
              <span className="text-muted">{t('Sous-total', 'Subtotal')}</span>
              <span className="font-semibold">{money(cart!.subtotalCents)}</span>
            </div>
            {!!cart!.reseller && cart!.reseller.discountCents - (cart!.reseller.tierDiscountCents ?? 0) > 0 && (
              <div className="flex items-center justify-between text-sm text-ok">
                <span>{t('Prix vendeur appliqué', 'Trade price applied')}</span>
                <span className="font-semibold">−{money(cart!.reseller.discountCents - (cart!.reseller.tierDiscountCents ?? 0))}</span>
              </div>
            )}
            {!!cart!.reseller?.tierDiscountCents && (
              <div className="flex items-center justify-between text-sm text-ok">
                <span>{cart!.reseller.tierName ? L(cart!.reseller.tierName) : t('Palier', 'Tier')} (+{cart!.reseller.tierPercent} %)</span>
                <span className="font-semibold">−{money(cart!.reseller.tierDiscountCents)}</span>
              </div>
            )}
            <p className="text-xs text-muted">{t('Frais de livraison calculés à l’étape suivante.', 'Shipping is calculated at the next step.')}</p>
            <div className="grid grid-cols-2 gap-2">
              <Link href="/panier" onClick={closeDrawer} className="btn btn-outline">
                {t('Voir le panier', 'View cart')}
              </Link>
              <Link href="/commande" onClick={closeDrawer} className="btn btn-primary">
                {t('Commander', 'Checkout')}
              </Link>
            </div>
          </div>
        ) : undefined
      }
    >
      {!lines.length ? (
        <EmptyState
          icon={ShoppingBag}
          title={t('Votre panier est vide', 'Your cart is empty')}
          text={t('Découvrez nos soins et ajoutez vos coups de cœur.', 'Discover our care range and add your favourites.')}
          action={
            <Link href="/boutique" onClick={closeDrawer} className="btn btn-primary">
              {t('Découvrir la boutique', 'Browse the shop')}
            </Link>
          }
        />
      ) : (
        <div className="space-y-5">
          <ResellerBar />
          <FreeShippingBar />
          <ul className="space-y-4">
            <AnimatePresence initial={false}>
              {lines.map((l) => (
                <motion.li key={l.variantId} layout initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -40, height: 0 }} className="flex gap-3">
                  <Link href={`/boutique/${l.slug}`} onClick={closeDrawer} className="h-20 w-20 shrink-0 overflow-hidden rounded-2xl bg-soft">
                    <Picture image={l.image} alt={L(l.name)} fit="contain" className="h-full w-full" sizes="80px" />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="line-clamp-2 text-sm font-medium leading-snug">{L(l.name)}</p>
                        {(l.variantName || l.volume) && <p className="text-xs text-muted">{[L(l.variantName), l.volume].filter(Boolean).join(' · ')}</p>}
                      </div>
                      <button type="button" onClick={() => change(l.variantId, 0)} className="rounded-full p-1.5 text-muted transition hover:bg-soft hover:text-bad" aria-label={t('Retirer', 'Remove')}>
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    {l.issue && <p className="mt-1 text-xs font-medium text-warn">{l.issue === 'REDUCED' ? t(`Quantité limitée à ${l.available}`, `Limited to ${l.available}`) : l.issue === 'OUT_OF_STOCK' ? t('Épuisé', 'Out of stock') : t('Indisponible', 'Unavailable')}</p>}
                    <div className="mt-2 flex items-center justify-between">
                      <QuantityStepper value={l.quantity} max={Math.min(l.available, cart!.maxPerLine ?? 20)} disabled={busy} onChange={(n) => change(l.variantId, n)} />
                      <span className="text-sm font-semibold">{l.resellerUnitCents != null && <s className="mr-1.5 text-xs font-normal text-muted">{money(l.totalCents)}</s>}{money(l.resellerUnitCents != null ? l.resellerUnitCents * l.quantity : l.totalCents)}</span>
                    </div>
                  </div>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </div>
      )}
    </Drawer>
  );
}

export function CartButton({ className }: { className?: string }) {
  const { t } = useI18n();
  const { count, openDrawer } = useCart();
  return (
    <button type="button" onClick={openDrawer} className={`btn btn-ghost btn-icon relative ${className ?? ''}`} aria-label={t(`Panier (${count})`, `Cart (${count})`)}>
      <ShoppingBag className="h-5 w-5" />
      <AnimatePresence>
        {count > 0 && (
          <motion.span key={count} initial={{ scale: 0.3 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={{ type: 'spring', stiffness: 500, damping: 14 }} className="absolute -right-0.5 -top-0.5 grid h-[1.15rem] min-w-[1.15rem] place-items-center rounded-full bg-primary px-1 text-[0.65rem] font-semibold text-on-primary">
            {count}
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );
}

export { Button };
