'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Copy, ExternalLink, PackageCheck, Truck, XCircle } from 'lucide-react';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { ORDER_STEPS_LABELS, orderStatusMeta } from '@/lib/status';
import type { OrderDetail, Shipment } from '@/lib/types';
import { Badge } from '@/components/ui/feedback';
import { useToast } from '@/components/ui/toast';

/** Frise de suivi : horizontale sur grand écran, verticale sur mobile */
export function OrderTimeline({ timeline }: { timeline: OrderDetail['timeline'] }) {
  const { t, date } = useI18n();
  const labels = ORDER_STEPS_LABELS(t);
  const steps = timeline.steps;
  const lastDone = steps.reduce((acc, s, i) => (s.done ? i : acc), -1);
  const progress = steps.length > 1 ? Math.max(0, lastDone) / (steps.length - 1) : 0;

  return (
    <div>
      {timeline.terminal && (
        <div className="mb-4 flex items-center gap-2 rounded-2xl border border-bad/30 bg-bad/10 px-4 py-3 text-sm text-bad">
          <XCircle className="h-4 w-4" />
          {orderStatusMeta(timeline.terminal.status, t).label}
          {timeline.terminal.at && <span className="opacity-80">· {date(timeline.terminal.at)}</span>}
        </div>
      )}
      {/* Horizontale */}
      <div className="relative hidden sm:block">
        <div className="absolute left-[10%] right-[10%] top-5 h-1 rounded-full bg-line" />
        <motion.div className="absolute left-[10%] top-5 h-1 origin-left rounded-full bg-primary" initial={{ scaleX: 0 }} animate={{ scaleX: progress }} style={{ width: '80%' }} transition={{ duration: 0.9, ease: 'easeOut' }} />
        <ol className="relative grid grid-cols-5">
          {steps.map((s, i) => (
            <li key={s.step} className="flex flex-col items-center text-center">
              <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.1 * i, type: 'spring' }} className={cx('grid h-10 w-10 place-items-center rounded-full border-2 bg-canvas', s.done ? 'border-primary bg-primary text-on-primary' : 'border-line text-muted', s.current && 'ring-4 ring-primary/20')}>
                {s.done ? <Check className="h-5 w-5" /> : <span className="text-sm">{i + 1}</span>}
              </motion.span>
              <span className={cx('mt-2 text-xs font-medium', s.done ? 'text-ink' : 'text-muted')}>{labels[s.step] ?? s.step}</span>
              {s.at && <span className="text-[11px] text-muted">{date(s.at, { day: 'numeric', month: 'short' })}</span>}
            </li>
          ))}
        </ol>
      </div>
      {/* Verticale */}
      <ol className="space-y-0 sm:hidden">
        {steps.map((s, i) => (
          <li key={s.step} className="relative flex gap-3 pb-5 last:pb-0">
            {i < steps.length - 1 && <span className={cx('absolute left-[15px] top-8 h-[calc(100%-1.5rem)] w-0.5', steps[i + 1].done ? 'bg-primary' : 'bg-line')} />}
            <span className={cx('z-10 grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 bg-canvas', s.done ? 'border-primary bg-primary text-on-primary' : 'border-line text-muted', s.current && 'ring-4 ring-primary/20')}>{s.done ? <Check className="h-4 w-4" /> : <span className="text-xs">{i + 1}</span>}</span>
            <div className="pt-1">
              <p className={cx('text-sm font-medium', s.done ? 'text-ink' : 'text-muted')}>{labels[s.step] ?? s.step}</p>
              {s.at && <p className="text-xs text-muted">{date(s.at)}</p>}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Colis : transporteur, numéro de suivi copiable et lien de suivi */
export function ShipmentCard({ shipment }: { shipment: Shipment }) {
  const { t, date } = useI18n();
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shipment.trackingNumber);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error(t('Copie impossible', 'Could not copy'));
    }
  };
  const delivered = shipment.status === 'DELIVERED' || !!shipment.deliveredAt;
  return (
    <div className="card-soft p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-primary/12 text-primary">{delivered ? <PackageCheck className="h-5 w-5" /> : <Truck className="h-5 w-5" />}</span>
          <div>
            <p className="font-semibold">{shipment.carrierName}</p>
            <p className="text-xs text-muted">{shipment.shippedAt ? `${t('Expédié le', 'Shipped on')} ${date(shipment.shippedAt)}` : ''}</p>
          </div>
        </div>
        <Badge tone={delivered ? 'success' : 'primary'}>{delivered ? t('Livré', 'Delivered') : t('En route', 'On its way')}</Badge>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button type="button" onClick={copy} className="inline-flex items-center gap-2 rounded-full border border-line bg-canvas px-3.5 py-2 font-mono text-sm transition hover:border-primary" title={t('Copier le numéro', 'Copy the number')}>
          {shipment.trackingNumber}
          {copied ? <Check className="h-4 w-4 text-ok" /> : <Copy className="h-4 w-4 text-muted" />}
        </button>
        {shipment.trackingUrl && (
          <a href={shipment.trackingUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary btn-sm">
            <ExternalLink className="h-4 w-4" />
            {t('Suivre mon colis', 'Track my parcel')}
          </a>
        )}
      </div>
    </div>
  );
}

export function AddressBlock({ title, address }: { title: string; address: Record<string, string> | null | undefined }) {
  if (!address) return null;
  return (
    <div>
      <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">{title}</h3>
      <address className="text-sm not-italic leading-relaxed">
        <span className="font-medium">
          {address.civility} {address.firstName} {address.lastName}
        </span>
        {address.company && <span className="block text-muted">{address.company}</span>}
        <span className="block">{address.line1}</span>
        {address.line2 && <span className="block">{address.line2}</span>}
        <span className="block">
          {address.postalCode} {address.city}
        </span>
        <span className="block">{address.country}</span>
        {address.phone && <span className="block text-muted">{address.phone}</span>}
      </address>
    </div>
  );
}
