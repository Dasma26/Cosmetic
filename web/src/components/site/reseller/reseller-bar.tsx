'use client';

import { motion } from 'framer-motion';
import { BadgePercent, Handshake } from 'lucide-react';
import { useCart } from '@/lib/cart';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';

/** Panier d'un revendeur : progression vers le tarif professionnel et le palier suivant */
export function ResellerBar({ className }: { className?: string }) {
  const { t, L } = useI18n();
  const { cart } = useCart();
  const r = cart?.reseller;
  if (!r || !cart.itemCount) return null;
  const target = r.nextTier?.minQty ?? r.quantity;
  const pct = Math.min(100, Math.round((r.quantity / Math.max(target, 1)) * 100));
  return (
    <div className={cx(className)}>
      <p className="mb-1.5 flex items-start gap-2 text-sm">
        {r.active ? <BadgePercent className="mt-0.5 h-4 w-4 shrink-0 text-ok" /> : <Handshake className="mt-0.5 h-4 w-4 shrink-0 text-primary" />}
        <span>
          {r.active ? (
            <>
              <span className="font-medium text-ok">
                {t('Tarif revendeur', 'Trade price')} −{r.percent} %{r.tierName ? ` · ${L(r.tierName)}` : ''}
              </span>
              {r.nextTier && <span className="text-muted"> {t(`— encore ${r.nextTier.missingQty} pour −${r.nextTier.percent} %`, `— ${r.nextTier.missingQty} more for −${r.nextTier.percent}%`)}</span>}
            </>
          ) : (
            t(`Encore ${r.missingQty} article(s) pour votre remise revendeur de ${r.nextTier?.percent ?? 0} % (minimum ${r.minQty}).`, `${r.missingQty} more item(s) to get your ${r.nextTier?.percent ?? 0}% trade discount (minimum ${r.minQty}).`)
          )}
        </span>
      </p>
      <div className="h-2 overflow-hidden rounded-full bg-soft">
        <motion.div className={cx('h-full rounded-full', r.active ? 'bg-ok' : 'bg-primary')} initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ type: 'spring', stiffness: 80, damping: 18 }} />
      </div>
    </div>
  );
}
