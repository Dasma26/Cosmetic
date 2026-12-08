'use client';

import { use, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { CalendarClock, CalendarPlus, Download, Info, Phone, XCircle } from 'lucide-react';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { appointmentStatusMeta } from '@/lib/status';
import type { Appointment } from '@/lib/types';
import { SlotPicker } from '@/components/shared/slot-picker';
import { Button } from '@/components/ui/button';
import { Badge, ErrorState, PageLoader } from '@/components/ui/feedback';
import { Field, Textarea } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/layout-bits';
import { Modal } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';

export default function AppointmentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { t, L, money, date, time, dateTime } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [moveOpen, setMoveOpen] = useState(false);
  const [newStart, setNewStart] = useState<string | null>(null);

  const { data: a, isLoading, isError, refetch } = useQuery({ queryKey: ['account', 'appointment', id], queryFn: () => api.get<Appointment>(`/account/appointments/${id}`) });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['account', 'appointment', id] });
    qc.invalidateQueries({ queryKey: ['account', 'appointments'] });
    qc.invalidateQueries({ queryKey: ['account', 'overview'] });
  };
  const cancel = useMutation({
    mutationFn: () => api.post(`/account/appointments/${id}/cancel`, { reason: reason.trim() || undefined }),
    onSuccess: () => {
      refresh();
      setCancelOpen(false);
      toast.success(t('Rendez-vous annulé', 'Appointment cancelled'));
    },
    onError: (e) => toast.error(e),
  });
  const move = useMutation({
    mutationFn: () => api.post(`/account/appointments/${id}/reschedule`, { startAt: newStart }),
    onSuccess: () => {
      refresh();
      setMoveOpen(false);
      setNewStart(null);
      toast.success(t('Rendez-vous déplacé', 'Appointment rescheduled'));
    },
    onError: (e) => toast.error(e),
  });

  if (isLoading) return <PageLoader />;
  if (isError || !a) return <ErrorState onRetry={() => refetch()} />;

  const meta = appointmentStatusMeta(a.status, t);
  const open = ['PENDING', 'CONFIRMED'].includes(a.status);

  return (
    <>
      <PageHeader
        back={{ href: '/compte/rendez-vous', label: t('Mes rendez-vous', 'My appointments') }}
        title={L(a.service.name)}
        description={a.number}
        actions={
          <Badge tone={meta.tone} dot className="!px-3.5 !py-1.5 !text-sm">
            {meta.label}
          </Badge>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="card overflow-hidden">
            <div className="bg-primary p-6 text-on-primary">
              <p className="text-sm opacity-80">{t('Date et heure', 'Date and time')}</p>
              <p className="mt-1 text-2xl font-semibold capitalize sm:text-3xl">{date(a.startAt, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
              <p className="mt-1 text-lg">
                {time(a.startAt)} – {time(a.endAt)} <span className="opacity-75">({a.durationMinutes} min)</span>
              </p>
            </div>
            <div className="space-y-5 p-6">
              {a.options.length > 0 && (
                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{t('Options choisies', 'Selected options')}</h3>
                  <ul className="space-y-1.5 text-sm">
                    {a.options.map((o) => (
                      <li key={o.id} className="flex justify-between gap-4">
                        <span>{L(o.name)}</span>
                        <span className="text-muted">{o.priceCents ? `+ ${money(o.priceCents)}` : ''}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {a.service.instructions && L(a.service.instructions) && (
                <div className="flex gap-3 rounded-2xl bg-soft p-4 text-sm">
                  <Info className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                  <div>
                    <p className="font-medium">{t('Avant votre venue', 'Before your visit')}</p>
                    <p className="mt-1 whitespace-pre-line text-muted">{L(a.service.instructions)}</p>
                  </div>
                </div>
              )}
              {a.customerNotes && (
                <div>
                  <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">{t('Votre message', 'Your message')}</h3>
                  <p className="text-sm">{a.customerNotes}</p>
                </div>
              )}
              {a.inspirationUrls.length > 0 && (
                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{t("Photos d'inspiration", 'Inspiration photos')}</h3>
                  <div className="flex flex-wrap gap-2">
                    {a.inspirationUrls.map((u) => (
                      <a key={u} href={u} target="_blank" rel="noopener noreferrer" className="h-20 w-20 overflow-hidden rounded-2xl bg-soft">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={u} alt="" className="h-full w-full object-cover" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
              {a.cancelReason && (
                <p className="rounded-2xl bg-bad/10 px-4 py-3 text-sm text-bad">
                  {t('Annulé', 'Cancelled')}: {a.cancelReason}
                </p>
              )}
            </div>
          </motion.section>
        </div>

        <div className="space-y-6">
          <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }} className="card p-5">
            <h2 className="mb-3 text-lg font-semibold">{t('Paiement', 'Payment')}</h2>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted">{t('Prix de la prestation', 'Service price')}</dt>
                <dd className="font-medium">{money(a.priceCents)}</dd>
              </div>
              {a.depositPaidCents > 0 && (
                <div className="flex justify-between">
                  <dt className="text-muted">{a.paymentMode === 'FULL' ? t('Payé en ligne', 'Paid online') : t('Acompte versé', 'Deposit paid')}</dt>
                  <dd className="font-medium text-ok">− {money(a.depositPaidCents - a.depositRefundedCents)}</dd>
                </div>
              )}
              <div className="flex justify-between border-t border-line pt-3 text-base font-semibold">
                <dt>{a.balanceCents === 0 ? t('Rien à régler sur place', 'Nothing to pay on site') : t('Reste à payer sur place', 'Balance due on site')}</dt>
                <dd>{money(a.balanceCents)}</dd>
              </div>
            </dl>
          </motion.section>

          {open && (
            <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12 }} className="card space-y-3 p-5">
              <h2 className="text-lg font-semibold">{t('Gérer', 'Manage')}</h2>
              {a.googleCalendarUrl && (
                <a href={a.googleCalendarUrl} target="_blank" rel="noopener noreferrer" className="btn btn-outline w-full">
                  <CalendarPlus className="h-4 w-4" />
                  {t('Ajouter à Google Agenda', 'Add to Google Calendar')}
                </a>
              )}
              {a.icsUrl && (
                <a href={a.icsUrl} className="btn btn-outline w-full">
                  <Download className="h-4 w-4" />
                  {t('Apple / Outlook (.ics)', 'Apple / Outlook (.ics)')}
                </a>
              )}
              <Button variant="outline" className="w-full" icon={CalendarClock} disabled={!a.canReschedule} onClick={() => setMoveOpen(true)}>
                {t('Déplacer le rendez-vous', 'Reschedule')}
              </Button>
              <Button variant="outline" className="w-full text-bad" icon={XCircle} disabled={!a.canCancel} onClick={() => setCancelOpen(true)}>
                {t('Annuler le rendez-vous', 'Cancel appointment')}
              </Button>
              <p className="flex gap-2 text-xs text-muted">
                <Phone className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {a.canCancelFree
                  ? t(`Annulation ou report gratuits jusqu'au ${dateTime(a.policy.cancelDeadline)}.`, `Free cancellation or rescheduling until ${dateTime(a.policy.cancelDeadline)}.`)
                  : t(`Le délai de ${a.policy.cancelNoticeHours} h est dépassé : contactez-nous pour toute modification.`, `The ${a.policy.cancelNoticeHours} h notice has passed: please contact us for any change.`)}
              </p>
            </motion.section>
          )}
        </div>
      </div>

      <Modal
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title={t('Annuler ce rendez-vous ?', 'Cancel this appointment?')}
        description={a.canCancelFree ? (a.policy.depositRefundableOnCancel ? t('Votre acompte sera remboursé.', 'Your deposit will be refunded.') : undefined) : t(`Le délai gratuit de ${a.policy.cancelNoticeHours} h est dépassé : l'acompte est conservé, et toute somme payée au-delà vous est remboursée.`, `The free ${a.policy.cancelNoticeHours} h window has passed: the deposit is kept and anything paid above it is refunded.`)}
        footer={
          <>
            <Button variant="outline" onClick={() => setCancelOpen(false)}>
              {t('Garder le rendez-vous', 'Keep it')}
            </Button>
            <Button variant="danger" loading={cancel.isPending} onClick={() => cancel.mutate()}>
              {t('Confirmer l’annulation', 'Confirm cancellation')}
            </Button>
          </>
        }
      >
        <Field label={t('Motif (facultatif)', 'Reason (optional)')}>
          <Textarea rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </Modal>

      <Modal
        open={moveOpen}
        onClose={() => setMoveOpen(false)}
        size="lg"
        title={t('Choisir un nouveau créneau', 'Pick a new time slot')}
        footer={
          <>
            <Button variant="outline" onClick={() => setMoveOpen(false)}>
              {t('Fermer', 'Close')}
            </Button>
            <Button loading={move.isPending} disabled={!newStart} onClick={() => move.mutate()}>
              {t('Confirmer le déplacement', 'Confirm the change')}
            </Button>
          </>
        }
      >
        <SlotPicker serviceId={a.service.id} optionIds={a.options.map((o) => o.id)} value={newStart} onChange={setNewStart} />
      </Modal>
    </>
  );
}
