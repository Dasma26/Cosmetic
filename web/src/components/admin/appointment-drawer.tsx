'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, CalendarClock, Check, CheckCheck, CreditCard, ExternalLink, Mail, Pencil, Phone, RotateCcw, UserX, X } from 'lucide-react';
import { ApiError, api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { appointmentStatusMeta, onSiteMethodLabel } from '@/lib/status';
import { useSite } from '@/lib/theme';
import { zoned, zonedToDate } from '@/lib/tz';
import type { Appointment, OnSiteMethod } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Badge, Skeleton } from '@/components/ui/feedback';
import { Checkbox, Field, Input, MoneyInput, Textarea } from '@/components/ui/form';
import { Drawer, Modal, useConfirm } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';
import { Info } from './bits';

type Detail = Appointment & { customerCompletedCount?: number };

/** Convertit un instant en valeur « datetime-local » dans le fuseau de la boutique */
export function toLocalInput(iso: string | Date, tz: string): string {
  const z = zoned(iso, tz);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${z.y}-${p(z.m)}-${p(z.d)}T${p(z.h)}:${p(z.mi)}`;
}
export function fromLocalInput(value: string, tz: string): string {
  const [date, time] = value.split('T');
  const [y, m, d] = date.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  return zonedToDate(y, m, d, h, mi, tz).toISOString();
}

export function AppointmentDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { t, L, money, dateTime, date, locale } = useI18n();
  const site = useSite();
  const tz = site?.tenant.timezone ?? 'Europe/Paris';
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const { can } = useAuth();
  const [modal, setModal] = useState<null | 'decline' | 'cancel' | 'move' | 'refund' | 'complete' | 'on-site'>(null);
  const [notes, setNotes] = useState<string | null>(null);

  const { data: a, isLoading } = useQuery({ queryKey: ['admin', 'appointment', id], queryFn: () => api.get<Detail>(`/admin/agenda/appointments/${id}`), enabled: !!id });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['admin', 'agenda'] });
    qc.invalidateQueries({ queryKey: ['admin', 'appointment', id] });
    qc.invalidateQueries({ queryKey: ['admin', 'to-process'] });
    qc.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
    qc.invalidateQueries({ queryKey: ['admin', 'appointments-history'] });
  };
  const act = useMutation({ mutationFn: (fn: () => Promise<unknown>) => fn(), onSuccess: () => { toast.success(t('Rendez-vous mis à jour', 'Appointment updated')); setModal(null); refresh(); }, onError: (e) => toast.error(errorMessage(e)) });
  const saveNotes = useMutation({ mutationFn: (v: string) => api.patch(`/admin/agenda/appointments/${id}/notes`, { adminNotes: v }), onSuccess: () => { toast.success(t('Note enregistrée', 'Note saved')); setNotes(null); refresh(); }, onError: (e) => toast.error(errorMessage(e)) });

  const m = a ? appointmentStatusMeta(a.status, t) : null;
  const open = a && ['PENDING', 'CONFIRMED'].includes(a.status);
  // Payé en ligne et pas encore rendu : remboursable à la main (geste commercial, échec du remboursement automatique…)
  const refundable = a ? a.depositPaidCents - a.depositRefundedCents : 0;
  // Clôture possible dès qu'il est confirmé, ou s'il est passé sans avoir été validé
  const closable = a && (a.status === 'CONFIRMED' || (a.status === 'PENDING' && new Date(a.endAt).getTime() < Date.now()));

  return (
    <>
      <Drawer open={!!id} onClose={onClose} width="max-w-lg" title={a ? `${a.number}` : t('Rendez-vous', 'Appointment')} description={a ? L(a.service.name) : undefined}>
        {isLoading || !a ? <Skeleton className="h-72" /> : (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center gap-2">
              {m && <Badge tone={m.tone} dot>{m.label}</Badge>}
              {a.source !== 'ONLINE' && <Badge tone="neutral">{a.source === 'ADMIN' ? t('Saisi par vous', 'Added by you') : a.source}</Badge>}
            </div>

            <div className="card-soft p-4">
              <p className="text-lg font-semibold capitalize">{date(a.startAt, { weekday: 'long', day: 'numeric', month: 'long', timeZone: tz })}</p>
              <p className="text-muted">{new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', timeZone: tz }).format(new Date(a.startAt))} → {new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', timeZone: tz }).format(new Date(a.endAt))} · {a.durationMinutes} min</p>
              {!!a.options.length && <ul className="mt-3 space-y-1 text-sm">{a.options.map((o) => <li key={o.id} className="flex justify-between"><span>{L(o.name)}</span><span className="text-muted">{o.priceCents ? `+${money(o.priceCents)}` : ''}</span></li>)}</ul>}
            </div>

            <dl className="grid grid-cols-2 gap-4">
              <Info label={t('Prix', 'Price')}>{money(a.priceCents)}</Info>
              <Info label={a.paymentMode === 'FREE' ? t('Paiement', 'Payment') : a.paymentMode === 'FULL' ? t('Paiement en ligne', 'Online payment') : t('Acompte réglé', 'Deposit paid')}>{a.paymentMode === 'FREE' ? t(`Sur place · ${money(a.priceCents)}`, `On site · ${money(a.priceCents)}`) : `${money(a.depositPaidCents - a.depositRefundedCents)} / ${money(a.depositCents)}`}</Info>
              <Info label={t('Reste à payer', 'Balance')}>{money(a.balanceCents)}</Info>
              {a.depositRefundedCents > 0 && <Info label={t('Remboursé', 'Refunded')}>{money(a.depositRefundedCents)}</Info>}
              {a.status === 'COMPLETED' && <Info label={t('Encaissé au salon', 'Collected on site')}>{a.onSitePaidCents ? `${money(a.onSitePaidCents)} · ${onSiteMethodLabel(a.onSiteMethod, t)}` : money(0)}</Info>}
              {(a.collectedCents ?? 0) > 0 && <Info label={t('Total encaissé', 'Total collected')}><span className="text-ok">{money(a.collectedCents ?? 0)}</span></Info>}
              <Info label={t('Créé le', 'Created')}>{dateTime(a.createdAt)}</Info>
              {a.completedAt && <Info label={t('Réalisé le', 'Completed on')}>{dateTime(a.completedAt)}</Info>}
            </dl>
            {a.status === 'COMPLETED' && (
              <div className="-mt-3 flex justify-end">
                <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setModal('on-site')}>{t("Modifier l'encaissement", 'Edit payment')}</Button>
              </div>
            )}

            <div className="space-y-2 rounded-3xl border border-line p-4">
              <p className="font-semibold">{a.customerName}</p>
              <a href={`mailto:${a.customerEmail}`} className="flex items-center gap-2 text-sm text-primary hover:underline"><Mail className="h-4 w-4" />{a.customerEmail}</a>
              {a.customerPhone && <a href={`tel:${a.customerPhone}`} className="flex items-center gap-2 text-sm text-primary hover:underline"><Phone className="h-4 w-4" />{a.customerPhone}</a>}
              {!!a.customerCompletedCount && <p className="text-xs text-muted">{a.customerCompletedCount} {t('rendez-vous déjà réalisé(s)', 'completed appointment(s)')}</p>}
              {a.userId && can('customers') && <Link href={`/admin/clientes/${a.userId}`} className="inline-flex items-center gap-1 text-xs text-primary hover:underline"><ExternalLink className="h-3 w-3" />{t('Voir la fiche cliente', 'View customer profile')}</Link>}
            </div>

            {a.customerNotes && <p className="rounded-2xl bg-soft/70 p-3 text-sm"><span className="mb-0.5 block text-xs font-semibold uppercase text-muted">{t('Message de la cliente', 'Customer message')}</span>{a.customerNotes}</p>}
            {!!a.inspirationUrls.length && (
              <div>
                <p className="label">{t("Photos d'inspiration", 'Inspiration photos')}</p>
                <div className="grid grid-cols-4 gap-2">{a.inspirationUrls.map((u) => <a key={u} href={u} target="_blank" rel="noopener noreferrer" className="aspect-square overflow-hidden rounded-2xl bg-soft">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={u} alt="" className="h-full w-full object-cover" /></a>)}</div>
              </div>
            )}
            {a.cancelReason && <p className="rounded-2xl bg-bad/10 p-3 text-sm text-bad">{t('Motif :', 'Reason:')} {a.cancelReason}</p>}

            <Field label={t('Note interne', 'Internal note')}>
              <Textarea rows={3} value={notes ?? a.adminNotes ?? ''} onChange={(e) => setNotes(e.target.value)} placeholder={t('Type de cheveux, produits à prévoir…', 'Hair type, products to prepare…')} />
            </Field>
            {notes !== null && notes !== (a.adminNotes ?? '') && <div className="-mt-3 flex justify-end gap-2"><Button size="sm" variant="ghost" onClick={() => setNotes(null)}>{t('Annuler', 'Cancel')}</Button><Button size="sm" loading={saveNotes.isPending} onClick={() => saveNotes.mutate(notes)}>{t('Enregistrer', 'Save')}</Button></div>}

            <div className="flex flex-col gap-2 border-t border-line pt-4">
              {a.status === 'PENDING' && <div className="grid grid-cols-2 gap-2"><Button icon={Check} loading={act.isPending} onClick={() => act.mutate(() => api.post(`/admin/agenda/appointments/${a.id}/confirm`))}>{t('Confirmer', 'Confirm')}</Button><Button variant="outline" icon={X} onClick={() => setModal('decline')}>{t('Refuser', 'Decline')}</Button></div>}
              {closable && <div className="grid grid-cols-2 gap-2"><Button icon={CheckCheck} onClick={() => setModal('complete')}>{t('Réalisé', 'Completed')}</Button><Button variant="outline" icon={UserX} onClick={async () => { if (await confirm({ title: t('Marquer comme absence ?', 'Mark as no-show?') })) act.mutate(() => api.patch(`/admin/agenda/appointments/${a.id}/status`, { status: 'NO_SHOW' })); }}>{t('Absente', 'No-show')}</Button></div>}
              {open && <div className="grid grid-cols-2 gap-2"><Button variant="outline" icon={CalendarClock} onClick={() => setModal('move')}>{t('Déplacer', 'Move')}</Button><Button variant="danger" icon={Ban} onClick={() => setModal('cancel')}>{t('Annuler', 'Cancel')}</Button></div>}
              {refundable > 0 && !open && <Button variant="outline" icon={RotateCcw} onClick={() => setModal('refund')}>{t(`Rembourser (jusqu’à ${money(refundable)})`, `Refund (up to ${money(refundable)})`)}</Button>}
            </div>
          </div>
        )}
      </Drawer>

      {a && <DeclineModal open={modal === 'decline'} onClose={() => setModal(null)} onSubmit={(reason) => act.mutate(() => api.post(`/admin/agenda/appointments/${a.id}/decline`, { reason: reason || undefined }))} loading={act.isPending} />}
      {a && <CancelModal open={modal === 'cancel'} onClose={() => setModal(null)} hasDeposit={a.depositPaidCents - a.depositRefundedCents > 0} loading={act.isPending} onSubmit={(body) => act.mutate(() => api.post(`/admin/agenda/appointments/${a.id}/cancel`, body))} />}
      {a && <RefundModal open={modal === 'refund'} onClose={() => setModal(null)} max={refundable} loading={act.isPending} onSubmit={(amountCents) => act.mutate(() => api.post(`/admin/agenda/appointments/${a.id}/refund`, { amountCents }))} />}
      {a && <PaymentModal key={`${a.id}-${modal}`} mode={modal === 'on-site' ? 'edit' : 'complete'} open={modal === 'complete' || modal === 'on-site'} onClose={() => setModal(null)} appointment={a} loading={act.isPending}
        onSubmit={(collectedCents, method) => act.mutate(() => modal === 'on-site'
          ? api.patch(`/admin/agenda/appointments/${a.id}/on-site-payment`, { collectedCents, method })
          : api.patch(`/admin/agenda/appointments/${a.id}/status`, { status: 'COMPLETED', collectedCents, method }))} />}
      {a && <MoveModal open={modal === 'move'} onClose={() => setModal(null)} appointment={a} tz={tz} onDone={() => { setModal(null); refresh(); }} />}
    </>
  );
}

function DeclineModal({ open, onClose, onSubmit, loading }: { open: boolean; onClose: () => void; onSubmit: (reason: string) => void; loading: boolean }) {
  const { t } = useI18n();
  const [reason, setReason] = useState('');
  return (
    <Modal open={open} onClose={onClose} title={t('Refuser la demande', 'Decline the request')} footer={<><Button variant="outline" onClick={onClose}>{t('Retour', 'Back')}</Button><Button variant="danger" loading={loading} onClick={() => onSubmit(reason)}>{t('Refuser', 'Decline')}</Button></>}>
      <Field label={t('Motif (envoyé à la cliente)', 'Reason (sent to the customer)')}><Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
    </Modal>
  );
}

function CancelModal({ open, onClose, onSubmit, hasDeposit, loading }: { open: boolean; onClose: () => void; onSubmit: (b: { reason?: string; refundDeposit: boolean; notifyCustomer: boolean }) => void; hasDeposit: boolean; loading: boolean }) {
  const { t } = useI18n();
  const [reason, setReason] = useState('');
  const [refund, setRefund] = useState(true);
  const [notify, setNotify] = useState(true);
  return (
    <Modal open={open} onClose={onClose} title={t('Annuler le rendez-vous', 'Cancel the appointment')} footer={<><Button variant="outline" onClick={onClose}>{t('Retour', 'Back')}</Button><Button variant="danger" loading={loading} onClick={() => onSubmit({ reason: reason || undefined, refundDeposit: hasDeposit && refund, notifyCustomer: notify })}>{t('Annuler le rendez-vous', 'Cancel appointment')}</Button></>}>
      <div className="space-y-4">
        <Field label={t('Motif', 'Reason')}><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        {hasDeposit && <Checkbox checked={refund} onChange={setRefund} label={t("Rembourser l'acompte", 'Refund the deposit')} />}
        <Checkbox checked={notify} onChange={setNotify} label={t('Prévenir la cliente', 'Notify the customer')} />
      </div>
    </Modal>
  );
}

/** Remboursement manuel : montant libre jusqu'au total payé en ligne et non encore rendu */
function RefundModal({ open, onClose, onSubmit, max, loading }: { open: boolean; onClose: () => void; onSubmit: (amountCents: number) => void; max: number; loading: boolean }) {
  const { t, money } = useI18n();
  const [cents, setCents] = useState<number | null>(null);
  const amount = cents ?? max;
  const invalid = amount <= 0 || amount > max;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('Rembourser la cliente', 'Refund the customer')}
      footer={<><Button variant="outline" onClick={onClose}>{t('Retour', 'Back')}</Button><Button icon={RotateCcw} loading={loading} disabled={invalid} onClick={() => onSubmit(amount)}>{t(`Rembourser ${money(amount)}`, `Refund ${money(amount)}`)}</Button></>}
    >
      <div className="space-y-4">
        <p className="text-sm text-muted">{t(`La somme revient sur la carte utilisée pour payer (5 à 10 jours selon la banque). Montant maximum : ${money(max)}.`, `The money goes back to the card used (5–10 days depending on the bank). Maximum: ${money(max)}.`)}</p>
        <Field label={t('Montant à rembourser', 'Amount to refund')} error={amount > max ? t(`Maximum ${money(max)}`, `Maximum ${money(max)}`) : undefined}>
          <MoneyInput cents={cents ?? max} onChange={setCents} />
        </Field>
        <div className="flex flex-wrap gap-2">
          {[max, Math.round(max / 2)].filter((v, i, arr) => v > 0 && arr.indexOf(v) === i).map((v) => (
            <button key={v} type="button" onClick={() => setCents(v)} className={`rounded-full border px-3 py-1 text-xs font-medium transition ${amount === v ? 'border-primary bg-primary/10 text-primary' : 'border-line hover:border-primary'}`}>{v === max ? t('Tout', 'All') : '50 %'} · {money(v)}</button>
          ))}
        </div>
      </div>
    </Modal>
  );
}

function MoveModal({ open, onClose, appointment, tz, onDone }: { open: boolean; onClose: () => void; appointment: Detail; tz: string; onDone: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const confirm = useConfirm();
  const [value, setValue] = useState('');
  const [notify, setNotify] = useState(true);
  const current = value || toLocalInput(appointment.startAt, tz);
  const run = async (force: boolean) => {
    try {
      await api.patch(`/admin/agenda/appointments/${appointment.id}/move`, { startAt: fromLocalInput(current, tz), force, notifyCustomer: notify });
      toast.success(t('Rendez-vous déplacé', 'Appointment moved'));
      onDone();
    } catch (e) {
      if (!force && e instanceof ApiError && e.status >= 400 && e.status < 500) {
        if (await confirm({ title: t('Créneau indisponible', 'Slot unavailable'), message: `${e.message} ${t('Déplacer quand même ?', 'Move anyway?')}`, confirmLabel: t('Forcer', 'Force'), danger: true })) return run(true);
      } else toast.error(errorMessage(e));
    }
  };
  return (
    <Modal open={open} onClose={onClose} title={t('Déplacer le rendez-vous', 'Move the appointment')} footer={<><Button variant="outline" onClick={onClose}>{t('Annuler', 'Cancel')}</Button><Button onClick={() => run(false)}>{t('Déplacer', 'Move')}</Button></>}>
      <div className="space-y-4">
        <Field label={t('Nouvelle date et heure', 'New date and time')}><Input type="datetime-local" step={900} value={current} onChange={(e) => setValue(e.target.value)} /></Field>
        <Checkbox checked={notify} onChange={setNotify} label={t('Prévenir la cliente', 'Notify the customer')} />
      </div>
    </Modal>
  );
}

/**
 * Clôture d'une prestation : ce qui a été encaissé au salon entre dans le chiffre d'affaires du jour.
 * Pré-rempli avec le solde restant ; modifiable (prix final « à partir de », supplément, geste commercial…).
 */
function PaymentModal({ open, onClose, onSubmit, appointment: a, loading, mode }: { open: boolean; onClose: () => void; onSubmit: (cents: number, method: OnSiteMethod) => void; appointment: Detail; loading: boolean; mode: 'complete' | 'edit' }) {
  const { t, money } = useI18n();
  const paidOnline = Math.max(0, a.depositPaidCents - a.depositRefundedCents);
  const initial = mode === 'edit' ? a.onSitePaidCents ?? 0 : a.balanceCents;
  const [cents, setCents] = useState<number | null>(initial);
  const [method, setMethod] = useState<OnSiteMethod>(a.onSiteMethod ?? 'CARD');
  const amount = cents ?? 0;
  const methods: { v: OnSiteMethod; label: string }[] = [
    { v: 'CARD', label: t('Carte', 'Card') },
    { v: 'CASH', label: t('Espèces', 'Cash') },
    { v: 'TRANSFER', label: t('Virement', 'Transfer') },
    { v: 'OTHER', label: t('Autre', 'Other') },
  ];
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === 'edit' ? t("Modifier l'encaissement au salon", 'Edit on-site payment') : t('Prestation réalisée', 'Service completed')}
      footer={<><Button variant="outline" onClick={onClose}>{t('Retour', 'Back')}</Button><Button icon={CheckCheck} loading={loading} onClick={() => onSubmit(amount, method)}>{mode === 'edit' ? t('Enregistrer', 'Save') : t('Clôturer', 'Close')}</Button></>}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl bg-soft/70 p-3"><p className="text-xs text-muted">{t('Prix', 'Price')}</p><p className="font-semibold">{money(a.priceCents)}</p></div>
          <div className="rounded-2xl bg-soft/70 p-3"><p className="text-xs text-muted">{t('Payé en ligne', 'Paid online')}</p><p className="font-semibold">{money(paidOnline)}</p></div>
          <div className="rounded-2xl bg-primary/10 p-3"><p className="text-xs text-muted">{t('Encaissé ici', 'Collected here')}</p><p className="font-semibold text-primary">{money(amount)}</p></div>
        </div>
        <Field label={t('Montant encaissé au salon', 'Amount collected on site')} hint={t('Mettez 0 si la cliente avait tout réglé en ligne.', 'Enter 0 if everything was paid online.')}>
          <MoneyInput cents={cents} onChange={setCents} />
        </Field>
        <div className="flex flex-wrap gap-2">
          {[a.balanceCents, 0].filter((v, i, arr) => arr.indexOf(v) === i).map((v) => (
            <button key={v} type="button" onClick={() => setCents(v)} className={`rounded-full border px-3 py-1 text-xs font-medium transition ${amount === v ? 'border-primary bg-primary/10 text-primary' : 'border-line hover:border-primary'}`}>{v === 0 ? t('Rien au salon', 'Nothing on site') : `${t('Solde', 'Balance')} · ${money(v)}`}</button>
          ))}
        </div>
        {amount > 0 && (
          <div>
            <p className="label">{t('Moyen de paiement', 'Payment method')}</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {methods.map((m) => (
                <button key={m.v} type="button" onClick={() => setMethod(m.v)} className={`flex items-center justify-center gap-1.5 rounded-2xl border px-3 py-2 text-sm font-medium transition ${method === m.v ? 'border-primary bg-primary/10 text-primary' : 'border-line hover:border-primary'}`}>
                  {m.v === 'CARD' && <CreditCard className="h-4 w-4" />}{m.label}
                </button>
              ))}
            </div>
          </div>
        )}
        <p className="text-xs text-muted">{t("Ce montant est ajouté au chiffre d'affaires du jour.", "This amount is added to today's revenue.")}</p>
      </div>
    </Modal>
  );
}
