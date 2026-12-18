'use client';

import { use, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Download, FileText, Package, Undo2, XCircle } from 'lucide-react';
import { api, downloadFile } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { orderStatusMeta } from '@/lib/status';
import type { OrderDetail } from '@/lib/types';
import { AddressBlock, OrderTimeline, ShipmentCard } from '@/components/shared/order-parts';
import { Button } from '@/components/ui/button';
import { Badge, ErrorState, PageLoader } from '@/components/ui/feedback';
import { Field, Textarea } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/layout-bits';
import { Modal, useConfirm } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';
import { useSite } from '@/lib/theme';

export default function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { t, L, money, dateTime } = useI18n();
  const toast = useToast();
  const confirm = useConfirm();
  const qc = useQueryClient();
  const site = useSite();
  const [returnOpen, setReturnOpen] = useState(false);
  const [reason, setReason] = useState('');

  const { data: order, isLoading, isError, refetch } = useQuery({ queryKey: ['account', 'order', id], queryFn: () => api.get<OrderDetail>(`/account/orders/${id}`) });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['account', 'order', id] });
    qc.invalidateQueries({ queryKey: ['account', 'orders'] });
    qc.invalidateQueries({ queryKey: ['account', 'overview'] });
  };

  const cancel = useMutation({
    mutationFn: () => api.post(`/account/orders/${id}/cancel`, {}),
    onSuccess: () => {
      refresh();
      toast.success(t('Commande annulée', 'Order cancelled'));
    },
    onError: (e) => toast.error(e),
  });
  const returnReq = useMutation({
    mutationFn: () => api.post(`/account/orders/${id}/return`, { reason }),
    onSuccess: () => {
      refresh();
      setReturnOpen(false);
      setReason('');
      toast.success(t('Demande de retour envoyée', 'Return request sent'));
    },
    onError: (e) => toast.error(e),
  });

  if (isLoading) return <PageLoader />;
  if (isError || !order) return <ErrorState onRetry={() => refetch()} />;

  const meta = orderStatusMeta(order.status, t);
  const canCancel = ['PENDING_PAYMENT', 'PAID'].includes(order.status);
  const canReturn = ['SHIPPED', 'DELIVERED'].includes(order.status);

  const askCancel = async () => {
    if (await confirm({ title: t('Annuler cette commande ?', 'Cancel this order?'), message: t('Si elle est déjà payée, vous serez remboursée.', 'If already paid, you will be refunded.'), confirmLabel: t('Annuler la commande', 'Cancel the order'), danger: true })) cancel.mutate();
  };

  return (
    <>
      <PageHeader
        back={{ href: '/compte/commandes', label: t('Mes commandes', 'My orders') }}
        title={order.number}
        description={`${t('Passée le', 'Placed on')} ${dateTime(order.createdAt)}`}
        actions={
          <Badge tone={meta.tone} dot className="!px-3.5 !py-1.5 !text-sm">
            {meta.label}
          </Badge>
        }
      />

      <div className="space-y-6">
        <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="card p-5 sm:p-6">
          <h2 className="mb-5 text-lg font-semibold">{t('Suivi de commande', 'Order tracking')}</h2>
          <OrderTimeline timeline={order.timeline} />
          {order.shipments.length > 0 && (
            <div className="mt-6 grid gap-3 md:grid-cols-2">
              {order.shipments.map((s) => (
                <ShipmentCard key={s.id} shipment={s} />
              ))}
            </div>
          )}
        </motion.section>

        <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
          <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }} className="card p-5 sm:p-6">
            <h2 className="mb-4 text-lg font-semibold">{t('Articles', 'Items')}</h2>
            <ul className="divide-y divide-line">
              {order.items.map((it) => (
                <li key={it.id} className="flex gap-4 py-4 first:pt-0 last:pb-0">
                  <span className="h-20 w-20 shrink-0 overflow-hidden rounded-2xl bg-soft">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {it.imageUrl ? <img src={it.imageUrl} alt="" className="h-full w-full object-cover" /> : <Package className="m-auto h-full w-6 text-muted" />}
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
              <Row label={t('Sous-total', 'Subtotal')} value={money(order.subtotalCents, order.currency)} />
              {order.discountCents > 0 && <Row label={`${order.reseller ? `${t('Prix vendeur (remise)', 'Trade price (discount)')}${order.reseller.tierName && order.reseller.tierPercent ? ` + ${L(order.reseller.tierName)} (+${order.reseller.tierPercent} %)` : ''}` : t('Réduction', 'Discount')}${order.promoCode ? ` (${order.promoCode})` : ''}`} value={`− ${money(order.discountCents, order.currency)}`} tone="ok" />}
              <Row label={`${t('Livraison', 'Shipping')}${order.shippingMethodName ? ` · ${L(order.shippingMethodName as never)}` : ''}`} value={order.shippingCents ? money(order.shippingCents, order.currency) : t('Offerte', 'Free')} />
              {order.taxCents > 0 && <Row label={t('dont TVA', 'incl. VAT')} value={money(order.taxCents, order.currency)} muted />}
              <div className="flex justify-between border-t border-line pt-3 text-base font-semibold">
                <dt>{t('Total', 'Total')}</dt>
                <dd>{money(order.totalCents, order.currency)}</dd>
              </div>
              {order.refundedCents > 0 && <Row label={t('Remboursé', 'Refunded')} value={money(order.refundedCents, order.currency)} tone="ok" />}
            </dl>
          </motion.section>

          <div className="space-y-6">
            <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12 }} className="card space-y-5 p-5">
              <AddressBlock title={t('Livraison', 'Shipping')} address={order.shippingAddress} />
              <AddressBlock title={t('Facturation', 'Billing')} address={order.billingAddress} />
              {order.customerNote && (
                <div>
                  <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">{t('Votre message', 'Your note')}</h3>
                  <p className="text-sm">{order.customerNote}</p>
                </div>
              )}
            </motion.section>

            {order.invoices.length > 0 && (
              <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.16 }} className="card p-5">
                <h2 className="mb-3 text-lg font-semibold">{t('Documents', 'Documents')}</h2>
                <ul className="space-y-2">
                  {order.invoices.map((inv) => (
                    <li key={inv.id}>
                      <button
                        type="button"
                        onClick={() => downloadFile(`/account/orders/${order.id}/invoices/${inv.id}`, `${inv.number}.pdf`).catch((e) => toast.error(e))}
                        className="flex w-full items-center gap-3 rounded-2xl border border-line px-4 py-3 text-left text-sm transition hover:border-primary/50 hover:bg-soft/50"
                      >
                        <FileText className="h-5 w-5 text-primary" />
                        <span className="flex-1">
                          {inv.type === 'CREDIT_NOTE' ? t('Avoir', 'Credit note') : t('Facture', 'Invoice')} {inv.number}
                        </span>
                        <Download className="h-4 w-4 text-muted" />
                      </button>
                    </li>
                  ))}
                </ul>
              </motion.section>
            )}

            {(canCancel || canReturn) && (
              <div className="flex flex-col gap-2">
                {canCancel && (
                  <Button variant="outline" icon={XCircle} className="text-bad" loading={cancel.isPending} onClick={askCancel}>
                    {t('Annuler la commande', 'Cancel the order')}
                  </Button>
                )}
                {canReturn && (
                  <Button variant="outline" icon={Undo2} onClick={() => setReturnOpen(true)}>
                    {t('Demander un retour', 'Request a return')}
                  </Button>
                )}
                {canReturn && site && <p className="text-center text-xs text-muted">{t(`Retours acceptés sous ${site.shop.returnPolicyDays} jours.`, `Returns accepted within ${site.shop.returnPolicyDays} days.`)}</p>}
              </div>
            )}
          </div>
        </div>
      </div>

      <Modal
        open={returnOpen}
        onClose={() => setReturnOpen(false)}
        title={t('Demande de retour', 'Return request')}
        description={t('Dites-nous ce qui ne va pas, nous revenons vers vous rapidement.', 'Tell us what went wrong, we will get back to you quickly.')}
        footer={
          <>
            <Button variant="outline" onClick={() => setReturnOpen(false)}>
              {t('Fermer', 'Close')}
            </Button>
            <Button loading={returnReq.isPending} disabled={reason.trim().length < 5} onClick={() => returnReq.mutate()}>
              {t('Envoyer la demande', 'Send the request')}
            </Button>
          </>
        }
      >
        <Field label={t('Motif du retour', 'Reason for the return')} required>
          <Textarea rows={5} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </Modal>
    </>
  );
}

function Row({ label, value, tone, muted }: { label: string; value: string; tone?: 'ok'; muted?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 ${muted ? 'text-muted' : ''}`}>
      <dt className="text-muted">{label}</dt>
      <dd className={tone === 'ok' ? 'font-medium text-ok' : 'font-medium'}>{value}</dd>
    </div>
  );
}
