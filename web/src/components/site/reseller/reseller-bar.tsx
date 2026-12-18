'use client';

import { motion } from 'framer-motion';
import { BadgeCheck, BadgePercent, Handshake } from 'lucide-react';
import { useCart } from '@/lib/cart';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';

/** Panier d'un revendeur : progression vers le minimum de commande qui débloque les prix vendeur */
export function ResellerBar({ className }: { className?: string }) {
  const { t, L } = useI18n();
  const { cart } = useCart();
  const r = cart?.reseller;
  if (!r || !cart.itemCount) return null;
  // Avant le minimum : la barre vise le minimum ; ensuite elle vise le palier suivant (pleine s'il n'y en a plus)
  const target = !r.active ? r.minQty : (r.nextTier?.minQty ?? r.quantity);
  const pct = Math.min(100, Math.round((r.quantity / Math.max(target, 1)) * 100));
  return (
    <div className={cx(className)}>
      <p className="mb-1.5 flex items-start gap-2 text-sm">
        {r.active ? (r.tierPercent > 0 ? <BadgePercent className="mt-0.5 h-4 w-4 shrink-0 text-ok" /> : <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-ok" />) : <Handshake className="mt-0.5 h-4 w-4 shrink-0 text-primary" />}
        <span>
          {r.active ? (
            <>
              <span className="font-medium text-ok">
                {t('Prix vendeur appliqué sur votre commande', 'Trade prices applied to your order')}
                {r.tierName && r.tierPercent > 0 && ` · ${L(r.tierName)} +${r.tierPercent} %`}
              </span>
              {r.nextTier && <span className="text-muted"> {t(`— encore ${r.nextTier.missingQty} pour ${L(r.nextTier.name)} (+${r.nextTier.percent} %)`, `— ${r.nextTier.missingQty} more for ${L(r.nextTier.name)} (+${r.nextTier.percent}%)`)}</span>}
            </>
          ) : (
            t(`Encore ${r.missingQty} article(s) pour débloquer vos prix vendeur (minimum ${r.minQty}).`, `${r.missingQty} more item(s) to unlock your trade prices (minimum ${r.minQty}).`)
          )}
        </span>
      </p>
      <div className="h-2 overflow-hidden rounded-full bg-soft">
        <motion.div className={cx('h-full rounded-full', r.active ? 'bg-ok' : 'bg-primary')} initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ type: 'spring', stiffness: 80, damping: 18 }} />
      </div>
    </div>
  );
}
