'use client';

import { motion } from 'framer-motion';
import { Handshake, Lock, Unlock } from 'lucide-react';
import { useCart } from '@/lib/cart';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useApprovedReseller, useResellerPrices } from './use-reseller';

/**
 * Prix vendeur d'une déclinaison pour la quantité que le revendeur s'apprête à ajouter.
 * null pour tout le monde sauf un revendeur validé dont l'espace est ouvert.
 * Le prix est fixe : seule la condition « minimum de commande » dépend de la quantité.
 */
export function useResellerQuote(variantId: string, priceCents: number, qty: number) {
  const reseller = useApprovedReseller();
  const prices = useResellerPrices();
  const { cart } = useCart();
  if (!reseller || reseller.needsTerms) return null;
  const unitCents = prices.data?.[variantId] ?? null;
  const inCart = cart?.reseller?.quantity ?? 0;
  const total = inCart + qty;
  const minQty = reseller.rules.minQty;
  const hasPrice = unitCents != null && unitCents < priceCents;
  return { unitCents: hasPrice ? unitCents : null, active: total >= minQty, total, inCart, minQty, missing: Math.max(0, minQty - total), loading: prices.isLoading };
}

/** Prix vendeur unique de la déclinaison, avec l'état du minimum de commande */
export function ResellerPrice({ variantId, priceCents, qty }: { variantId: string; priceCents: number; qty: number }) {
  const { t, money } = useI18n();
  const quote = useResellerQuote(variantId, priceCents, qty);
  if (!quote || quote.loading) return null;
  const { unitCents, active, total, minQty, missing } = quote;
  if (unitCents == null) return null; // pas de prix vendeur pour cette déclinaison : on n'affiche rien

  const percent = Math.round((1 - unitCents / priceCents) * 100);
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mt-3 overflow-hidden rounded-2xl border border-primary/30 bg-primary/5 p-3 sm:mt-4 sm:p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-primary">
          <Handshake className="h-4 w-4" />
          {t('Prix vendeur', 'Trade price')}
        </p>
        <span className="inline-flex items-center gap-1 rounded-full bg-ok/15 px-2 py-0.5 text-xs font-semibold text-ok">−{percent} %</span>
      </div>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
        <span className="text-xl font-semibold text-primary sm:text-2xl">{money(unitCents)}</span>
        <span className="text-xs text-muted">{t('par unité · prix public', 'each · retail price')} <s>{money(priceCents)}</s></span>
      </div>
      <p className={cx('mt-1.5 flex items-start gap-1.5 text-xs', active ? 'text-ok' : 'text-muted')}>
        {active ? <Unlock className="mt-px h-3.5 w-3.5 shrink-0" /> : <Lock className="mt-px h-3.5 w-3.5 shrink-0" />}
        {active
          ? t(`Prix vendeur appliqué (${total} article(s) dans votre commande).`, `Trade price applied (${total} item(s) in your order).`)
          : t(`Appliqué dès ${minQty} articles dans la commande — il en manque ${missing}.`, `Applied from ${minQty} items per order — ${missing} to go.`)}
      </p>
    </motion.div>
  );
}
