'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { BadgePercent, Handshake } from 'lucide-react';
import { useCart } from '@/lib/cart';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { estimate, sortTiers } from '@/lib/reseller';
import { useApprovedReseller } from './use-reseller';

/** Remise applicable au revendeur pour la quantité qu'il s'apprête à ajouter (null pour tout le monde sauf un revendeur validé) */
export function useResellerQuote(qty: number) {
  const reseller = useApprovedReseller();
  const { cart } = useCart();
  if (!reseller || reseller.needsTerms) return null;
  const inCart = cart?.reseller?.quantity ?? 0;
  const total = inCart + qty;
  const r = estimate(reseller.rules, total, reseller.rules.minQty, reseller.profile.customDiscountPercent);
  return { ...reseller, r, total, inCart, missing: Math.max(0, reseller.rules.minQty - total) };
}

/** Prix revendeur d'une déclinaison : palier atteint avec le panier, et tous les paliers côte à côte */
export function ResellerPrice({ priceCents, qty }: { priceCents: number; qty: number }) {
  const { t, money } = useI18n();
  const quote = useResellerQuote(qty);
  if (!quote) return null;
  const { rules, profile, r, total, missing } = quote;
  const custom = profile.customDiscountPercent;
  const tiers = custom == null ? sortTiers(rules.tiers) : [];
  const shown = r.active ? r.percent : (r.next?.percent ?? 0);
  const at = (percent: number) => Math.round(priceCents * (1 - percent / 100));

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mt-3 overflow-hidden rounded-2xl border border-primary/30 bg-primary/5 p-3 sm:mt-4 sm:p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-primary">
          <Handshake className="h-4 w-4" />
          {t('Prix revendeur', 'Reseller price')}
        </p>
        {r.active && (
          <motion.span key={r.percent} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="inline-flex items-center gap-1 rounded-full bg-ok/15 px-2 py-0.5 text-xs font-semibold text-ok">
            <BadgePercent className="h-3.5 w-3.5" />−{r.percent} %
          </motion.span>
        )}
      </div>

      <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
        <AnimatePresence mode="popLayout">
          <motion.span key={shown} initial={{ y: 8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -8, opacity: 0 }} className="text-xl font-semibold text-primary sm:text-2xl">{money(at(shown))}</motion.span>
        </AnimatePresence>
        <span className="text-xs text-muted">{t('par unité · prix public conseillé', 'each · recommended retail price')} <s>{money(priceCents)}</s></span>
      </div>
      <p className={cx('mt-1 text-xs', r.active ? 'text-ok' : 'text-muted')}>
        {r.active
          ? t(`Remise appliquée avec ${total} article(s) dans votre commande.`, `Discount applied with ${total} item(s) in your order.`)
          : t(`Remise à partir de ${rules.minQty} articles dans la commande (il en manque ${missing}).`, `Discount from ${rules.minQty} items per order (${missing} to go).`)}
      </p>

      {tiers.length > 0 && (
        <div className="mt-2.5 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${tiers.length}, minmax(0, 1fr))` }}>
          {tiers.map((tier) => {
            const on = r.active && r.tier?.id === tier.id;
            return (
              <div key={tier.id} className={cx('min-w-0 rounded-xl border px-1 py-1.5 text-center [container-type:inline-size] transition-colors', on ? 'border-primary bg-primary text-on-primary' : 'border-line bg-canvas')}>
                <span className="block text-[clamp(0.55rem,13cqw,0.7rem)] opacity-80">{t(`dès ${tier.minQty}`, `from ${tier.minQty}`)}</span>
                <span className="block whitespace-nowrap text-[clamp(0.7rem,18cqw,0.95rem)] font-semibold">{money(at(tier.percent))}</span>
                <span className="block text-[clamp(0.55rem,13cqw,0.7rem)] opacity-80">−{tier.percent} %</span>
              </div>
            );
          })}
        </div>
      )}
    </motion.div>
  );
}
