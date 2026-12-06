'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarOff, Plus, Sun, Trash2, TriangleAlert } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useSite } from '@/lib/theme';
import { dayLabel, mondayOf, addDays, todayIn } from '@/lib/tz';
import { Button } from '@/components/ui/button';
import { Badge, EmptyState, Skeleton } from '@/components/ui/feedback';
import { Field, Input, Select } from '@/components/ui/form';
import { Section } from '@/components/ui/layout-bits';
import { EditableSection } from '@/components/ui/editable-section';
import { Modal, useConfirm } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';
import { fromLocalInput } from './appointment-drawer';
import { updateAt } from './bits';

interface Rule {
  weekday: number;
  startTime: string;
  endTime: string;
  capacity: number;
}

/** Horaires d'ouverture hebdomadaires : fiche verrouillée jusqu'à « Modifier » */
export function WeeklyHours() {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['admin', 'agenda', 'rules'], queryFn: () => api.get<Rule[]>('/admin/agenda/rules') });
  const [rules, setRules] = useState<Rule[]>([]);
  useEffect(() => { if (data) setRules(data.map((r) => ({ weekday: r.weekday, startTime: r.startTime, endTime: r.endTime, capacity: r.capacity ?? 1 }))); }, [data]);

  const monday = mondayOf(todayIn('UTC'));
  const reset = () => data && setRules(data.map((r) => ({ weekday: r.weekday, startTime: r.startTime, endTime: r.endTime, capacity: r.capacity ?? 1 })));

  if (isLoading) return <Skeleton className="h-96" />;
  return (
    <EditableSection
      title={t("Horaires d'ouverture", 'Opening hours')}
      description={t('Plages sur lesquelles vos clientes peuvent réserver. Plusieurs plages par jour sont possibles.', 'Time ranges customers can book. Several ranges per day are allowed.')}
      onCancel={reset}
      onSave={async () => {
        for (const r of rules) if (r.endTime <= r.startTime) throw new Error(`${t('Horaire invalide', 'Invalid time')} : ${r.startTime} → ${r.endTime}`);
        const res = await api.put<Rule[]>('/admin/agenda/rules', { rules });
        qc.setQueryData(['admin', 'agenda', 'rules'], res);
        qc.invalidateQueries({ queryKey: ['admin', 'agenda'] });
      }}
    >
      {(editing) => (
        <div className="divide-y divide-line/70">
          {[1, 2, 3, 4, 5, 6, 7].map((wd) => {
            const day = rules.map((r, i) => ({ r, i })).filter((x) => x.r.weekday === wd);
            return (
              <div key={wd} className="grid gap-3 py-4 sm:grid-cols-[140px_1fr]">
                <p className="pt-2 font-medium capitalize">{dayLabel(addDays(monday, wd - 1), locale, { weekday: 'long' })}</p>
                <div className="space-y-2">
                  {day.length === 0 && <p className="pt-2 text-sm text-muted">{t('Fermé', 'Closed')}</p>}
                  {day.map(({ r, i }) => (
                    <div key={i} className="flex flex-wrap items-center gap-2">
                      <Input type="time" className="!w-28" value={r.startTime} onChange={(e) => setRules(updateAt(rules, i, { startTime: e.target.value }))} />
                      <span className="text-muted">→</span>
                      <Input type="time" className="!w-28" value={r.endTime} onChange={(e) => setRules(updateAt(rules, i, { endTime: e.target.value }))} />
                      <label className="flex items-center gap-1.5 text-xs text-muted">{t('Places', 'Seats')}<Input type="number" min={1} max={20} className="!w-16" value={r.capacity} onChange={(e) => setRules(updateAt(rules, i, { capacity: Math.min(20, Math.max(1, Number(e.target.value) || 1)) }))} /></label>
                      {editing && <Button size="icon" variant="ghost" icon={Trash2} className="text-bad" aria-label={t('Retirer', 'Remove')} onClick={() => setRules(rules.filter((_, idx) => idx !== i))} />}
                    </div>
                  ))}
                  {editing && <Button size="sm" variant="ghost" icon={Plus} onClick={() => setRules([...rules, { weekday: wd, startTime: '09:00', endTime: '18:00', capacity: 1 }])}>{t('Ajouter une plage', 'Add a range')}</Button>}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </EditableSection>
  );
}

interface Exception {
  id: string;
  type: 'CLOSED' | 'OPEN' | 'BLOCKED';
  startAt: string;
  endAt: string;
  capacity: number | null;
  reason: string | null;
}
interface Conflict {
  id: string;
  number: string;
  customerName: string;
  startAt: string;
  service: { name: Record<string, string> };
}

/** Congés, plages bloquées et ouvertures exceptionnelles */
export function Closures() {
  const { t, L, date, dateTime } = useI18n();
  const site = useSite();
  const tz = site?.tenant.timezone ?? 'Europe/Paris';
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<Exception['type']>('CLOSED');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [reason, setReason] = useState('');
  const [capacity, setCapacity] = useState(1);
  const { data, isLoading } = useQuery({ queryKey: ['admin', 'agenda', 'exceptions'], queryFn: () => api.get<Exception[]>('/admin/agenda/exceptions') });
  const preview = useQuery({
    queryKey: ['admin', 'agenda', 'conflicts', start, end],
    queryFn: () => api.get<Conflict[]>('/admin/agenda/conflicts', { from: fromLocalInput(start, tz), to: fromLocalInput(end, tz) }),
    enabled: open && type !== 'OPEN' && !!start && !!end && end > start,
  });

  const create = useMutation({
    mutationFn: () => api.post<{ conflicts: Conflict[] }>('/admin/agenda/exceptions', { type, startAt: fromLocalInput(start, tz), endAt: fromLocalInput(end, tz), ...(reason.trim() ? { reason: reason.trim() } : {}), ...(type === 'OPEN' ? { capacity } : {}) }),
    onSuccess: (res) => {
      toast.success(res.conflicts?.length ? t(`Enregistré : ${res.conflicts.length} rendez-vous à déplacer`, `Saved: ${res.conflicts.length} appointment(s) to move`) : t('Enregistré', 'Saved'));
      setOpen(false);
      setStart(''); setEnd(''); setReason('');
      qc.invalidateQueries({ queryKey: ['admin', 'agenda'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const remove = useMutation({ mutationFn: (id: string) => api.del(`/admin/agenda/exceptions/${id}`), onSuccess: () => { toast.success(t('Supprimé', 'Removed')); qc.invalidateQueries({ queryKey: ['admin', 'agenda'] }); }, onError: (e) => toast.error(errorMessage(e)) });
  const meta = (x: Exception['type']) => ({ CLOSED: { label: t('Congé', 'Closed'), icon: CalendarOff, tone: 'danger' as const }, BLOCKED: { label: t('Plage bloquée', 'Blocked'), icon: CalendarOff, tone: 'warning' as const }, OPEN: { label: t('Ouverture exceptionnelle', 'Special opening'), icon: Sun, tone: 'success' as const } })[x];

  return (
    <>
      <Section title={t('Congés et exceptions', 'Time off and exceptions')} description={t("Fermez un jour férié, bloquez une plage ou ouvrez un samedi exceptionnel.", 'Close a holiday, block a slot or open an extra Saturday.')} actions={<Button size="sm" icon={Plus} onClick={() => setOpen(true)}>{t('Ajouter', 'Add')}</Button>}>
        {isLoading ? <Skeleton className="h-32" /> : !data?.length ? <EmptyState icon={CalendarOff} title={t('Aucune exception à venir', 'No upcoming exceptions')} /> : (
          <ul className="space-y-2">
            {data.map((x) => {
              const m = meta(x.type);
              return (
                <li key={x.id} className="flex items-center gap-3 rounded-2xl border border-line p-3">
                  <m.icon className="h-5 w-5 shrink-0 text-muted" />
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="font-medium">{dateTime(x.startAt)} → {date(x.endAt, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</p>
                    {x.reason && <p className="truncate text-xs text-muted">{x.reason}</p>}
                  </div>
                  <Badge tone={m.tone}>{m.label}</Badge>
                  <Button size="icon" variant="ghost" icon={Trash2} className="text-bad" aria-label={t('Supprimer', 'Delete')} onClick={async () => { if (await confirm({ title: t('Supprimer cette exception ?', 'Remove this exception?'), danger: true })) remove.mutate(x.id); }} />
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <Modal open={open} onClose={() => setOpen(false)} size="lg" title={t('Nouvelle exception', 'New exception')} footer={<><Button variant="outline" onClick={() => setOpen(false)}>{t('Annuler', 'Cancel')}</Button><Button loading={create.isPending} disabled={!start || !end || end <= start} onClick={() => create.mutate()}>{t('Enregistrer', 'Save')}</Button></>}>
        <div className="space-y-4">
          <Field label={t('Type', 'Type')}>
            <Select value={type} onChange={(e) => setType(e.target.value as Exception['type'])}>
              <option value="CLOSED">{t('Congé / fermeture', 'Time off / closure')}</option>
              <option value="BLOCKED">{t('Plage bloquée', 'Blocked range')}</option>
              <option value="OPEN">{t('Ouverture exceptionnelle', 'Special opening')}</option>
            </Select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('Début', 'Start')}><Input type="datetime-local" value={start} onChange={(e) => { setStart(e.target.value); if (!end) setEnd(e.target.value.slice(0, 11) + '23:59'); }} /></Field>
            <Field label={t('Fin', 'End')}><Input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
          </div>
          {type === 'OPEN' && <Field label={t('Places simultanées', 'Simultaneous seats')}><Input type="number" min={1} value={capacity} onChange={(e) => setCapacity(Math.max(1, Number(e.target.value) || 1))} /></Field>}
          <Field label={t('Motif (facultatif)', 'Reason (optional)')}><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('Vacances, formation…', 'Holiday, training…')} /></Field>
          {!!preview.data?.length && (
            <div className="rounded-2xl border border-warn/40 bg-warn/10 p-3 text-sm">
              <p className="mb-2 flex items-center gap-2 font-semibold text-warn"><TriangleAlert className="h-4 w-4" />{t(`${preview.data.length} rendez-vous déjà pris sur cette période`, `${preview.data.length} appointment(s) already booked in this period`)}</p>
              <ul className="space-y-1">{preview.data.map((c) => <li key={c.id}>{dateTime(c.startAt)} · {c.customerName} · {L(c.service.name)}</li>)}</ul>
              <p className="mt-2 text-xs text-muted">{t("Ils ne sont pas annulés automatiquement : déplacez-les depuis l'agenda.", "They aren't cancelled automatically: move them from the agenda.")}</p>
            </div>
          )}
        </div>
      </Modal>
    </>
  );
}
