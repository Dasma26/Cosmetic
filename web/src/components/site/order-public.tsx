'use client';

import { motion } from 'framer-motion';
import { Package } from 'lucide-react';
import { useI18n } from '@/lib/i18n';
import { orderStatusMeta } from '@/lib/status';
import type { OrderDetail } from '@/lib/types';
import { Badge } from '@/components/ui/feedback';
import { AddressBlock, OrderTimeline, ShipmentCard } from '@/components/shared/order-parts';

/** Détail d'une commande côté vitrine (confirmation et suivi invité) */
export function PublicOrder({ order }: { order: OrderDetail }) {
  const { t, L, money, dateTime } = useI18n();
  const meta = orderStatusMeta(order.status, t);
  return (
    <div className="space-y-6">
      <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="card p-5 sm:p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">{t('Commande', 'Order')} {order.number}</h2>
            <p className="text-sm text-muted">{t('Passée le', 'Placed on')} {dateTime(order.createdAt)}</p>
          </div>
          <Badge tone={meta.tone} dot className="!px-3.5 !py-1.5 !text-sm">
            {meta.label}
          </Badge>
        </div>
        <OrderTimeline timeline={order.timeline} />
        {order.shipments.length > 0 && (
          <div className="mt-6 grid gap-3 md:grid-cols-2">
            {order.shipments.map((s) => (
              <ShipmentCard key={s.id} shipment={s} />
            ))}
          </div>
        )}
      </motion.section>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }} className="card p-5 sm:p-6">
          <h2 className="mb-4 text-lg font-semibold">{t('Articles', 'Items')}</h2>
          <ul className="divide-y divide-line">
            {order.items.map((it) => (
              <li key={it.id} className="flex gap-4 py-4 first:pt-0 last:pb-0">
                <span className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-2xl bg-soft">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {it.imageUrl ? <img src={it.imageUrl} alt="" className="h-full w-full object-cover" /> : <Package className="h-6 w-6 text-muted" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{L(it.name)}</p>
                  {it.variantName && <p className="text-sm text-muted">{L(it.variantName)}</p>}
                  <p className="mt-1 text-sm text-muted">
                    {money(it.unitPriceCents, order.currency)} × {it.quantity}
                  </p>
                </div>
                <p className="font-semibold">{money(it.totalCents, order.currency)}</p>
              </li>
            ))}
          </ul>
          <dl className="mt-5 space-y-2 border-t border-line pt-4 text-sm">
            <div className="flex justify-between"><dt className="text-muted">{t('Sous-total', 'Subtotal')}</dt><dd>{money(order.subtotalCents, order.currency)}</dd></div>
            {order.discountCents > 0 && <div className="flex justify-between text-ok"><dt>{t('Réduction', 'Discount')}</dt><dd>− {money(order.discountCents, order.currency)}</dd></div>}
            <div className="flex justify-between"><dt className="text-muted">{t('Livraison', 'Shipping')}</dt><dd>{order.shippingCents ? money(order.shippingCents, order.currency) : t('Offerte', 'Free')}</dd></div>
            <div className="flex justify-between border-t border-line pt-3 text-base font-semibold"><dt>{t('Total', 'Total')}</dt><dd>{money(order.totalCents, order.currency)}</dd></div>
          </dl>
        </motion.section>
        <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12 }} className="card h-fit space-y-5 p-5">
          <AddressBlock title={t('Livraison', 'Shipping')} address={order.shippingAddress} />
          <AddressBlock title={t('Facturation', 'Billing')} address={order.billingAddress} />
        </motion.section>
      </div>
    </div>
  );
}
