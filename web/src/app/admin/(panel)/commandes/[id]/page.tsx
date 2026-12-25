'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Ban, CheckCheck, FileText, Package, PackageCheck, Pencil, Printer, RotateCcw, Send, Trash2, Truck, Undo2, User } from 'lucide-react';
import { api, errorMessage, openFile } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { orderStatusMeta, paymentStatusMeta } from '@/lib/status';
import type { OrderDetail, Shipment } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Badge, ErrorState, PageLoader } from '@/components/ui/feedback';
import { Checkbox, Field, Input, MoneyInput, SegmentedControl, Select, Textarea } from '@/components/ui/form';
import { PageHeader, Section } from '@/components/ui/layout-bits';
import { Modal, useConfirm } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';
import { AddressBlock, OrderTimeline, ShipmentCard } from '@/components/shared/order-parts';
import { SendcloudPanel } from '@/components/admin/sendcloud-panel';

interface Carrier {
  id: string;
  name: string;
  code: string;
  trackingUrlTemplate: string | null;
  isActive: boolean;
}
type AdminOrder = OrderDetail & { customer?: { id: string; firstName: string | null; lastName: string | null; email: string; phone: string | null } | null; customerOrdersCount?: number };

export default function AdminOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { t, L, money, dateTime } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const { can } = useAuth();
  const [modal, setModal] = useState<null | 'ship' | 'refund' | 'cancel'>(null);
  const [editShipment, setEditShipment] = useState<Shipment | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const { data: sc } = useQuery({ queryKey: ['admin', 'sendcloud', 'status'], queryFn: () => api.get<{ configured: boolean }>('/admin/sendcloud/status'), staleTime: 5 * 60_000, retry: false });
  const sendcloudOn = !!sc?.configured;
  const { data: o, isLoading, isError, refetch } = useQuery({ queryKey: ['admin', 'order', id], queryFn: () => api.get<AdminOrder>(`/admin/orders/${id}`) });
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin'] });
  const act = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => {
      toast.success(t('Commande mise à jour', 'Order updated'));
      refresh();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const saveNote = useMutation({
    mutationFn: (v: string) => api.patch(`/admin/orders/${id}/note`, { internalNote: v }),
    onSuccess: () => {
      toast.success(t('Note enregistrée', 'Note saved'));
      setNote(null);
      refresh();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (isError) return <ErrorState onRetry={() => refetch()} />;
  if (isLoading || !o) return <PageLoader />;

  const sm = orderStatusMeta(o.status, t);
  const pm = paymentStatusMeta(o.paymentStatus, t);
  const canShip = can('shipping') && ['PAID', 'PREPARING', 'SHIPPED'].includes(o.status);
  const refundable = o.totalCents - o.refundedCents;
  const open = ['PAID', 'PREPARING'].includes(o.status);

  return (
    <>
      <PageHeader
        back={{ href: '/admin/commandes', label: t('Commandes', 'Orders') }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {o.number}
            <Badge tone={sm.tone} dot>{sm.label}</Badge>
            <Badge tone={pm.tone}>{pm.label}</Badge>
          </span>
        }
        description={`${dateTime(o.createdAt)} · ${o.email}`}
        actions={
          <>
            <Button variant="outline" size="sm" icon={Printer} onClick={() => openFile(`/admin/orders/${o.id}/picking-slip`).catch((e) => toast.error(errorMessage(e)))}>{t('Bon de préparation', 'Picking slip')}</Button>
            {o.status === 'PAID' && <Button size="sm" icon={Package} loading={act.isPending} onClick={() => act.mutate(() => api.patch(`/admin/orders/${o.id}/status`, { status: 'PREPARING' }))}>{t('Passer en préparation', 'Start preparing')}</Button>}
            {canShip && <Button size="sm" icon={Truck} onClick={() => setModal('ship')}>{t('Expédier', 'Ship')}</Button>}
          </>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <Section title={t('Suivi', 'Progress')}>
            <OrderTimeline timeline={o.timeline} />
          </Section>

          <Section title={t('Articles', 'Items')} padded={false}>
            <ul className="divide-y divide-line/70">
              {o.items.map((it) => (
                <li key={it.id} className="flex items-center gap-4 p-4">
                  <span className="h-16 w-16 shrink-0 overflow-hidden rounded-2xl bg-soft">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {it.imageUrl ? <img src={it.imageUrl} alt="" className="h-full w-full object-cover" /> : <Package className="m-auto h-full w-6 text-muted" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{L(it.name)}</p>
                    <p className="truncate text-xs text-muted">{[it.variantName ? L(it.variantName) : null, it.sku].filter(Boolean).join(' · ')}</p>
                    <p className="text-sm text-muted">{money(it.unitPriceCents, o.currency)} × {it.quantity}</p>
                  </div>
                  <p className="font-semibold">{money(it.totalCents, o.currency)}</p>
                </li>
              ))}
            </ul>
            <dl className="space-y-1.5 border-t border-line p-5 text-sm">
              <Row label={t('Sous-total', 'Subtotal')} value={money(o.subtotalCents, o.currency)} />
              {o.discountCents > 0 && <Row label={`${o.reseller ? `${t('Prix vendeur (remise)', 'Trade price (discount)')}${o.reseller.tierName && o.reseller.tierPercent ? ` + ${L(o.reseller.tierName)} (+${o.reseller.tierPercent} %)` : ''}` : t('Remise', 'Discount')}${o.promoCode ? ` (${o.promoCode})` : ''}`} value={`− ${money(o.discountCents, o.currency)}`} />}
              <Row label={`${t('Livraison', 'Shipping')}${o.shippingMethodName ? ` · ${L(o.shippingMethodName as never)}` : ''}`} value={money(o.shippingCents, o.currency)} />
              {o.taxCents > 0 && <Row label={t('dont TVA', 'incl. VAT')} value={money(o.taxCents, o.currency)} />}
              <Row label={t('Total', 'Total')} value={money(o.totalCents, o.currency)} strong />
              {o.refundedCents > 0 && <Row label={t('Remboursé', 'Refunded')} value={`− ${money(o.refundedCents, o.currency)}`} tone="text-bad" />}
            </dl>
          </Section>

          <Section title={t('Colis et suivi', 'Parcels and tracking')} actions={canShip ? <Button size="sm" variant="outline" icon={Truck} onClick={() => setModal('ship')}>{t('Ajouter un colis', 'Add a parcel')}</Button> : undefined}>
            {o.shipments.length === 0 ? (
              <p className="text-sm text-muted">{t("Aucun colis expédié pour l'instant.", 'No parcel shipped yet.')}</p>
            ) : (
              <div className="space-y-3">
                {o.shipments.map((s) => {
                  const delivered = s.status === 'DELIVERED' || !!s.deliveredAt;
                  return (
                    <div key={s.id}>
                      <ShipmentCard shipment={s} />
                      {can('shipping') && (
                        <div className="mt-2 flex flex-wrap gap-2">
                          {sendcloudOn && s.trackingUrl?.includes('sendcloud') && <Button size="sm" variant="outline" icon={Printer} onClick={() => openFile(`/admin/sendcloud/shipments/${s.id}/label`).catch((e) => toast.error(errorMessage(e)))}>{t('Étiquette', 'Label')}</Button>}
                          {!delivered && <Button size="sm" variant="outline" icon={CheckCheck} onClick={() => act.mutate(() => api.post(`/admin/shipments/${s.id}/delivered`))}>{t('Marquer livré', 'Mark delivered')}</Button>}
                          <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditShipment(s)}>{t('Corriger', 'Edit')}</Button>
                          <Button size="sm" variant="ghost" icon={Trash2} className="text-bad" onClick={async () => { if (await confirm({ title: t('Supprimer ce colis ?', 'Delete this parcel?'), message: t('Le numéro de suivi sera retiré de la commande.', 'The tracking number will be removed from the order.'), danger: true })) act.mutate(() => api.del(`/admin/shipments/${s.id}`)); }}>{t('Supprimer', 'Delete')}</Button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Section>

          {!!o.events?.length && (
            <Section title={t('Historique', 'History')}>
              <ol className="relative space-y-4 border-l border-line pl-5">
                {o.events.map((e) => (
                  <li key={e.id} className="relative">
                    <span className="absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full bg-primary" />
                    <p className="text-sm font-medium">{eventLabel(e.type, e.data, t)}</p>
                    <p className="text-xs text-muted">{dateTime(e.createdAt)}</p>
                  </li>
                ))}
              </ol>
            </Section>
          )}
        </div>

        <div className="space-y-6">
          <Section title={t('Cliente', 'Customer')}>
            <div className="flex items-start gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary/12 text-primary"><User className="h-5 w-5" /></span>
              <div className="min-w-0 text-sm">
                <p className="font-medium">{o.shippingAddress.firstName} {o.shippingAddress.lastName}</p>
                <a href={`mailto:${o.email}`} className="block truncate text-primary hover:underline">{o.email}</a>
                {o.shippingAddress.phone && <a href={`tel:${o.shippingAddress.phone}`} className="block text-muted">{o.shippingAddress.phone}</a>}
                <p className="mt-1 text-xs text-muted">{o.customerOrdersCount ?? 1} {t('commande(s) payée(s)', 'paid order(s)')}</p>
                {o.customer && can('customers') && <Link href={`/admin/clientes/${o.customer.id}`} className="mt-1 inline-block text-xs text-primary hover:underline">{t('Voir la fiche', 'View profile')}</Link>}
              </div>
            </div>
            {o.customerNote && <p className="mt-4 rounded-2xl bg-soft/70 p-3 text-sm"><span className="mb-0.5 block text-xs font-semibold uppercase text-muted">{t('Message de la cliente', 'Customer message')}</span>{o.customerNote}</p>}
            <div className="mt-5 grid gap-5 sm:grid-cols-2 xl:grid-cols-1">
              <AddressBlock title={t('Livraison', 'Shipping')} address={o.shippingAddress} />
              <AddressBlock title={t('Facturation', 'Billing')} address={o.billingAddress} />
            </div>
          </Section>

          <Section title={t('Note interne', 'Internal note')} description={t("Visible uniquement par l'équipe.", 'Visible to the team only.')}>
            <Textarea rows={3} value={note ?? o.internalNote ?? ''} onChange={(e) => setNote(e.target.value)} placeholder={t('Ex. : cadeau, emballage soigné…', 'E.g. gift, careful packaging…')} />
            {note !== null && note !== (o.internalNote ?? '') && (
              <div className="mt-3 flex justify-end gap-2">
                <Button size="sm" variant="ghost" onClick={() => setNote(null)}>{t('Annuler', 'Cancel')}</Button>
                <Button size="sm" loading={saveNote.isPending} onClick={() => saveNote.mutate(note)}>{t('Enregistrer', 'Save')}</Button>
              </div>
            )}
          </Section>

          <Section title={t('Documents', 'Documents')}>
            {o.invoices.length ? (
              <ul className="space-y-2">
                {o.invoices.map((inv) => (
                  <li key={inv.id}>
                    <button type="button" onClick={() => openFile(`/admin/orders/${o.id}/invoices/${inv.id}`).catch((e) => toast.error(errorMessage(e)))} className="flex w-full items-center gap-3 rounded-2xl border border-line p-3 text-left text-sm transition hover:border-primary">
                      <FileText className="h-5 w-5 text-primary" />
                      <span className="flex-1">{inv.type === 'CREDIT_NOTE' ? t('Avoir', 'Credit note') : t('Facture', 'Invoice')} {inv.number}</span>
                      <span className="text-muted">{money(inv.totalCents, o.currency)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">{t('La facture est générée au paiement.', 'The invoice is issued on payment.')}</p>
            )}
          </Section>

          <Section title={t('Actions', 'Actions')}>
            <div className="flex flex-col gap-2">
              {o.status === 'SHIPPED' && <Button variant="outline" icon={PackageCheck} loading={act.isPending} onClick={() => act.mutate(() => api.patch(`/admin/orders/${o.id}/status`, { status: 'DELIVERED' }))}>{t('Marquer comme livrée', 'Mark as delivered')}</Button>}
              {['SHIPPED', 'DELIVERED'].includes(o.status) && <Button variant="outline" icon={Undo2} onClick={async () => { if (await confirm({ title: t('Marquer comme retournée ?', 'Mark as returned?') })) act.mutate(() => api.patch(`/admin/orders/${o.id}/status`, { status: 'RETURNED' })); }}>{t('Marquer comme retournée', 'Mark as returned')}</Button>}
              {o.paymentStatus !== 'PENDING' && refundable > 0 && <Button variant="outline" icon={RotateCcw} onClick={() => setModal('refund')}>{t('Rembourser', 'Refund')}</Button>}
              {(open || o.status === 'PENDING_PAYMENT') && <Button variant="danger" icon={Ban} onClick={() => setModal('cancel')}>{t('Annuler la commande', 'Cancel order')}</Button>}
            </div>
          </Section>
        </div>
      </div>

      <ShipModal open={modal === 'ship'} onClose={() => setModal(null)} order={o} onDone={refresh} />
      <ShipmentEditModal shipment={editShipment} onClose={() => setEditShipment(null)} onDone={refresh} />
      <RefundModal open={modal === 'refund'} onClose={() => setModal(null)} order={o} onDone={refresh} />
      <CancelModal open={modal === 'cancel'} onClose={() => setModal(null)} order={o} onDone={refresh} />
    </>
  );
}

function Row({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: string }) {
  return (
    <div className={cx('flex justify-between gap-4', strong && 'border-t border-line pt-2 text-base font-semibold', tone)}>
      <dt className={strong ? '' : 'text-muted'}>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function eventLabel(type: string, data: Record<string, unknown> | null, t: (fr: string, en: string) => string): string {
  const to = typeof data?.to === 'string' ? (data.to as string) : '';
  switch (type) {
    case 'STATUS':
      return `${t('Statut :', 'Status:')} ${orderStatusMeta(to, t).label}`;
    case 'PAID':
      return t('Paiement reçu', 'Payment received');
    case 'SHIPMENT_CREATED':
      return t('Colis ajouté', 'Parcel added');
    case 'SHIPMENT_UPDATED':
      return t('Colis corrigé', 'Parcel updated');
    case 'SENDCLOUD_LABEL':
      return data?.unsaved ? t('⚠️ Étiquette Sendcloud créée mais colis non enregistré : saisir le suivi à la main', '⚠️ Sendcloud label created but parcel not saved: enter tracking manually') : t('Étiquette Sendcloud créée', 'Sendcloud label created');
    case 'DELIVERED':
      return t('Livrée', 'Delivered');
    case 'CREATED':
      return t('Commande créée', 'Order created');
    case 'REFUND':
    case 'REFUNDED': {
      const amount = typeof data?.amountCents === 'number' ? ` · ${((data.amountCents as number) / 100).toFixed(2).replace('.', ',')} €` : '';
      return data?.external ? t(`Remboursement fait depuis Stripe${amount}`, `Refund made in Stripe${amount}`) : t(`Remboursement effectué${amount}`, `Refund issued${amount}`);
    }
    case 'REFUND_FAILED':
      return t('⚠️ Remboursement automatique échoué : à refaire avec « Rembourser »', '⚠️ Automatic refund failed: use “Refund”');
    case 'PAYMENT_FAILED':
      return t('Paiement refusé par la banque', 'Payment declined');
    case 'PAYMENT_MISMATCH':
      return t('⚠️ Montant encaissé différent du total : vérifier dans Stripe', '⚠️ Amount received differs from total: check Stripe');
    case 'DISPUTE_OPENED':
      return t('⚠️ Paiement contesté par la cliente (litige bancaire)', '⚠️ Payment disputed (chargeback)');
    case 'CANCELLED':
      return t('Commande annulée', 'Order cancelled');
    case 'RETURN_REQUESTED':
      return t('Retour demandé par la cliente', 'Return requested by the customer');
    case 'NOTE':
      return t('Note interne modifiée', 'Internal note edited');
    default:
      return type.replace(/_/g, ' ').toLowerCase();
  }
}

/** Remaining quantity per item, given already created shipments */
function remainingByItem(o: OrderDetail): Record<string, number> {
  const shipped: Record<string, number> = {};
  for (const s of o.shipments) {
    const items = Array.isArray(s.items) ? (s.items as { orderItemId?: string; quantity?: number }[]) : [];
    for (const it of items) if (it.orderItemId) shipped[it.orderItemId] = (shipped[it.orderItemId] ?? 0) + (it.quantity ?? 0);
  }
  return Object.fromEntries(o.items.map((i) => [i.id, Math.max(0, i.quantity - (shipped[i.id] ?? 0))]));
}

function ShipModal({ open, onClose, order, onDone }: { open: boolean; onClose: () => void; order: OrderDetail; onDone: () => void }) {
  const { t, L } = useI18n();
  const toast = useToast();
  const { data: carriers } = useQuery({ queryKey: ['admin', 'carriers'], queryFn: () => api.get<Carrier[]>('/admin/carriers'), enabled: open });
  const active = (carriers ?? []).filter((c) => c.isActive);
  const [carrierId, setCarrierId] = useState('');
  const [tracking, setTracking] = useState('');
  const [url, setUrl] = useState('');
  const [note, setNote] = useState('');
  const [notify, setNotify] = useState(true);
  const [partial, setPartial] = useState(false);
  const remaining = remainingByItem(order);
  const [qty, setQty] = useState<Record<string, number>>({});
  const { data: sc } = useQuery({ queryKey: ['admin', 'sendcloud', 'status'], queryFn: () => api.get<{ configured: boolean }>('/admin/sendcloud/status'), staleTime: 5 * 60_000, retry: false, enabled: open });
  const [mode, setMode] = useState<'auto' | 'manual'>('auto');
  const auto = !!sc?.configured && mode === 'auto';
  const carrier = active.find((c) => c.id === (carrierId || active[0]?.id));
  const needsUrl = !!carrier && !carrier.trackingUrlTemplate;

  const m = useMutation({
    mutationFn: () =>
      api.post(`/admin/orders/${order.id}/shipments`, {
        carrierId: carrier!.id,
        trackingNumber: tracking.trim(),
        ...(needsUrl && url.trim() ? { trackingUrl: url.trim() } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
        notifyCustomer: notify,
        ...(partial ? { items: order.items.map((i) => ({ orderItemId: i.id, quantity: qty[i.id] ?? 0 })).filter((i) => i.quantity > 0) } : {}),
      }),
    onSuccess: () => {
      toast.success(t('Colis ajouté, la cliente est prévenue', 'Parcel added, the customer has been notified'));
      setTracking('');
      setUrl('');
      setNote('');
      onDone();
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={t("Espace d'expédition", 'Shipping desk')}
      description={auto ? t('Comparez les transporteurs, achetez l’étiquette et prévenez la cliente en un clic.', 'Compare carriers, buy the label and notify the customer in one click.') : t('Choisissez le transporteur et saisissez le numéro de suivi : le lien est généré automatiquement.', 'Pick the carrier and enter the tracking number: the link is generated automatically.')}
      footer={
        auto ? undefined : (
          <>
            <Button variant="outline" onClick={onClose}>{t('Annuler', 'Cancel')}</Button>
            <Button icon={Send} loading={m.isPending} disabled={!carrier || !tracking.trim()} onClick={() => m.mutate()}>{t('Enregistrer et prévenir', 'Save and notify')}</Button>
          </>
        )
      }
    >
      <div className="space-y-4">
        {sc?.configured && (
          <SegmentedControl value={mode} onChange={setMode} options={[{ value: 'auto', label: t('Étiquette Sendcloud', 'Sendcloud label') }, { value: 'manual', label: t('Saisie manuelle', 'Manual entry') }]} />
        )}
        {auto && open && <SendcloudPanel orderId={order.id} onDone={onDone} onClose={onClose} />}
        {!auto && (<>
        {active.length === 0 && <p className="rounded-2xl bg-warn/12 p-3 text-sm">{t("Aucun transporteur actif. Ajoutez-en un dans Livraison → Transporteurs.", 'No active carrier. Add one under Delivery → Carriers.')}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('Transporteur', 'Carrier')} required>
            <Select value={carrier?.id ?? ''} onChange={(e) => setCarrierId(e.target.value)}>
              {active.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          <Field label={t('Numéro de suivi', 'Tracking number')} required>
            <Input value={tracking} onChange={(e) => setTracking(e.target.value)} placeholder="6A12345678901" autoFocus />
          </Field>
        </div>
        {needsUrl && (
          <Field label={t('Lien de suivi', 'Tracking link')} hint={t('Ce transporteur n’a pas de modèle de lien : collez l’adresse de suivi.', 'This carrier has no link template: paste the tracking URL.')}>
            <Input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" />
          </Field>
        )}
        <Field label={t('Note (facultatif)', 'Note (optional)')}>
          <Input value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <Checkbox checked={notify} onChange={setNotify} label={t('Prévenir la cliente par e-mail et notification', 'Notify the customer by email and push')} />
        {order.items.length > 1 || order.items.some((i) => i.quantity > 1) ? (
          <div>
            <Checkbox checked={partial} onChange={(v) => { setPartial(v); if (v) setQty(Object.fromEntries(order.items.map((i) => [i.id, remaining[i.id] ?? 0]))); }} label={t('Expédition partielle (choisir les articles de ce colis)', 'Partial shipment (choose the items in this parcel)')} />
            {partial && (
              <ul className="mt-3 space-y-2">
                {order.items.map((i) => (
                  <li key={i.id} className="flex items-center gap-3 rounded-2xl border border-line p-3 text-sm">
                    <span className="min-w-0 flex-1 truncate">{L(i.name)}</span>
                    <span className="text-xs text-muted">{t('Reste', 'Left')} {remaining[i.id] ?? 0}</span>
                    <input type="number" min={0} max={remaining[i.id] ?? 0} className="input !w-20 !py-1.5" value={qty[i.id] ?? 0} onChange={(e) => setQty({ ...qty, [i.id]: Math.min(remaining[i.id] ?? 0, Math.max(0, Number(e.target.value) || 0)) })} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}
        </>)}
      </div>
    </Modal>
  );
}

function ShipmentEditModal({ shipment, onClose, onDone }: { shipment: Shipment | null; onClose: () => void; onDone: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const { data: carriers } = useQuery({ queryKey: ['admin', 'carriers'], queryFn: () => api.get<Carrier[]>('/admin/carriers'), enabled: !!shipment });
  const [carrierId, setCarrierId] = useState<string | null>(null);
  const [tracking, setTracking] = useState<string | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [resend, setResend] = useState(true);
  const m = useMutation({
    mutationFn: () => api.patch(`/admin/shipments/${shipment!.id}`, { carrierId: carrierId ?? shipment!.carrierId ?? undefined, trackingNumber: tracking ?? undefined, ...(url ? { trackingUrl: url } : {}), resendNotification: resend }),
    onSuccess: () => { toast.success(t('Colis corrigé', 'Parcel updated')); onDone(); close(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const close = () => { setCarrierId(null); setTracking(null); setUrl(null); onClose(); };
  return (
    <Modal open={!!shipment} onClose={close} title={t('Corriger le colis', 'Edit parcel')} footer={<><Button variant="outline" onClick={close}>{t('Annuler', 'Cancel')}</Button><Button loading={m.isPending} onClick={() => m.mutate()}>{t('Enregistrer', 'Save')}</Button></>}>
      {shipment && (
        <div className="space-y-4">
          <Field label={t('Transporteur', 'Carrier')}>
            <Select value={carrierId ?? shipment.carrierId ?? ''} onChange={(e) => setCarrierId(e.target.value)}>
              {!shipment.carrierId && <option value="">{shipment.carrierName}</option>}
              {(carriers ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          <Field label={t('Numéro de suivi', 'Tracking number')}><Input value={tracking ?? shipment.trackingNumber} onChange={(e) => setTracking(e.target.value)} /></Field>
          <Field label={t('Lien de suivi (facultatif)', 'Tracking link (optional)')}><Input type="url" value={url ?? shipment.trackingUrl ?? ''} onChange={(e) => setUrl(e.target.value)} /></Field>
          <Checkbox checked={resend} onChange={setResend} label={t('Renvoyer le message « colis en route »', 'Resend the “parcel on its way” message')} />
        </div>
      )}
    </Modal>
  );
}

function RefundModal({ open, onClose, order, onDone }: { open: boolean; onClose: () => void; order: OrderDetail; onDone: () => void }) {
  const { t, money } = useI18n();
  const toast = useToast();
  const left = order.totalCents - order.refundedCents;
  const [amount, setAmount] = useState<number | null>(null);
  const [reason, setReason] = useState('');
  const [restock, setRestock] = useState(false);
  const value = amount ?? left;
  const m = useMutation({
    mutationFn: () => api.post(`/admin/orders/${order.id}/refund`, { amountCents: value, ...(reason.trim() ? { reason: reason.trim() } : {}), restock }),
    onSuccess: () => { toast.success(t('Remboursement effectué', 'Refund issued')); onDone(); onClose(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Modal open={open} onClose={onClose} title={t('Rembourser', 'Refund')} description={`${t('Reste remboursable :', 'Refundable:')} ${money(left, order.currency)}`} footer={<><Button variant="outline" onClick={onClose}>{t('Annuler', 'Cancel')}</Button><Button variant="danger" loading={m.isPending} disabled={value <= 0 || value > left} onClick={() => m.mutate()}>{t('Rembourser', 'Refund')} {money(value, order.currency)}</Button></>}>
      <div className="space-y-4">
        <Field label={t('Montant', 'Amount')}><MoneyInput cents={value} onChange={(c) => setAmount(c ?? 0)} /></Field>
        <Field label={t('Motif', 'Reason')}><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <Checkbox checked={restock} onChange={setRestock} label={t('Remettre les articles en stock', 'Put the items back in stock')} />
      </div>
    </Modal>
  );
}

function CancelModal({ open, onClose, order, onDone }: { open: boolean; onClose: () => void; order: OrderDetail; onDone: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [refund, setRefund] = useState(true);
  const [notify, setNotify] = useState(true);
  const paid = order.paymentStatus === 'PAID';
  const m = useMutation({
    mutationFn: () => api.post(`/admin/orders/${order.id}/cancel`, { ...(reason.trim() ? { reason: reason.trim() } : {}), refund: paid && refund, notifyCustomer: notify }),
    onSuccess: () => { toast.success(t('Commande annulée', 'Order cancelled')); onDone(); onClose(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Modal open={open} onClose={onClose} title={t('Annuler la commande ?', 'Cancel this order?')} footer={<><Button variant="outline" onClick={onClose}>{t('Retour', 'Back')}</Button><Button variant="danger" loading={m.isPending} onClick={() => m.mutate()}>{t('Annuler la commande', 'Cancel order')}</Button></>}>
      <div className="space-y-4">
        <Field label={t('Motif (facultatif)', 'Reason (optional)')}><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        {paid && <Checkbox checked={refund} onChange={setRefund} label={t('Rembourser automatiquement le paiement', 'Automatically refund the payment')} />}
        <Checkbox checked={notify} onChange={setNotify} label={t('Prévenir la cliente', 'Notify the customer')} />
      </div>
    </Modal>
  );
}
