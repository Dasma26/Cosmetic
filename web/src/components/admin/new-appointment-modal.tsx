'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, api, errorMessage } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useSite } from '@/lib/theme';
import type { Localized } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, Select, SegmentedControl, Textarea } from '@/components/ui/form';
import { Modal, useConfirm } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';
import { fromLocalInput } from './appointment-drawer';

export interface AdminService {
  id: string;
  name: Localized;
  durationMinutes: number;
  priceCents: number;
  isActive: boolean;
  options: { id: string; group: string | null; name: Localized; priceCents: number; extraMinutes: number; isActive: boolean }[];
}

/** Création d'un rendez-vous pris par téléphone ou en boutique */
export function NewAppointmentModal({ open, onClose, initialStart }: { open: boolean; onClose: () => void; initialStart?: string }) {
  const { t, L, money } = useI18n();
  const site = useSite();
  const tz = site?.tenant.timezone ?? 'Europe/Paris';
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const { data: services } = useQuery({ queryKey: ['admin', 'services'], queryFn: () => api.get<AdminService[]>('/admin/services'), enabled: open });
  const active = (services ?? []).filter((s) => s.isActive);
  const [serviceId, setServiceId] = useState('');
  const [optionIds, setOptionIds] = useState<string[]>([]);
  const [start, setStart] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [status, setStatus] = useState<'CONFIRMED' | 'PENDING'>('CONFIRMED');
  const [notes, setNotes] = useState('');
  const [notify, setNotify] = useState(true);

  useEffect(() => {
    if (open) {
      setStart(initialStart ?? '');
      setServiceId('');
      setOptionIds([]);
      setName('');
      setEmail('');
      setPhone('');
      setNotes('');
    }
  }, [open, initialStart]);

  const service = active.find((s) => s.id === (serviceId || active[0]?.id));
  const options = (service?.options ?? []).filter((o) => o.isActive);
  const chosen = options.filter((o) => optionIds.includes(o.id));
  const total = (service?.priceCents ?? 0) + chosen.reduce((s, o) => s + o.priceCents, 0);
  const minutes = (service?.durationMinutes ?? 0) + chosen.reduce((s, o) => s + o.extraMinutes, 0);

  const create = useMutation({
    mutationFn: (force: boolean) =>
      api.post('/admin/agenda/appointments', {
        serviceId: service!.id,
        optionIds,
        startAt: fromLocalInput(start, tz),
        customerName: name.trim(),
        ...(email.trim() ? { customerEmail: email.trim() } : {}),
        ...(phone.trim() ? { customerPhone: phone.trim() } : {}),
        status,
        ...(notes.trim() ? { adminNotes: notes.trim() } : {}),
        force,
        notifyCustomer: notify && !!email.trim(),
      }),
    onSuccess: () => {
      toast.success(t('Rendez-vous créé', 'Appointment created'));
      qc.invalidateQueries({ queryKey: ['admin', 'agenda'] });
      qc.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
      onClose();
    },
    onError: async (e) => {
      if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 401 && e.status !== 403) {
        if (await confirm({ title: t('Créneau indisponible', 'Slot unavailable'), message: `${e.message} ${t('Créer quand même ?', 'Create anyway?')}`, confirmLabel: t('Forcer', 'Force'), danger: true })) create.mutate(true);
      } else toast.error(errorMessage(e));
    },
  });

  return (
    <Modal open={open} onClose={onClose} size="lg" title={t('Nouveau rendez-vous', 'New appointment')} description={t('Cliente au téléphone ou en boutique.', 'Customer by phone or in person.')}
      footer={<><Button variant="outline" onClick={onClose}>{t('Annuler', 'Cancel')}</Button><Button loading={create.isPending} disabled={!service || !start || !name.trim()} onClick={() => create.mutate(false)}>{t('Créer', 'Create')}</Button></>}>
      <div className="space-y-4">
        <Field label={t('Prestation', 'Service')} required>
          <Select value={service?.id ?? ''} onChange={(e) => { setServiceId(e.target.value); setOptionIds([]); }}>{active.map((s) => <option key={s.id} value={s.id}>{L(s.name)} · {money(s.priceCents)}</option>)}</Select>
        </Field>
        {options.length > 0 && (
          <div>
            <p className="label">{t('Options', 'Options')}</p>
            <div className="grid gap-1 sm:grid-cols-2">{options.map((o) => <Checkbox key={o.id} checked={optionIds.includes(o.id)} onChange={(on) => setOptionIds(on ? [...optionIds, o.id] : optionIds.filter((x) => x !== o.id))} label={`${L(o.name)}${o.priceCents ? ` (+${money(o.priceCents)})` : ''}`} />)}</div>
          </div>
        )}
        {service && <p className="rounded-2xl bg-primary/8 px-3 py-2 text-sm"><strong>{money(total)}</strong> · {minutes} min</p>}
        <Field label={t('Date et heure', 'Date and time')} required><Input type="datetime-local" step={900} value={start} onChange={(e) => setStart(e.target.value)} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('Nom de la cliente', 'Customer name')} required><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label={t('Téléphone', 'Phone')}><Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
          <Field label="E-mail" hint={t('Pour envoyer la confirmation.', 'To send the confirmation.')} className="sm:col-span-2"><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        </div>
        <Field label={t('Statut', 'Status')}><SegmentedControl value={status} onChange={setStatus} options={[{ value: 'CONFIRMED', label: t('Confirmé', 'Confirmed') }, { value: 'PENDING', label: t('À valider', 'Pending') }]} /></Field>
        <Field label={t('Note interne', 'Internal note')}><Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <Checkbox checked={notify} onChange={setNotify} disabled={!email.trim()} label={t('Envoyer la confirmation par e-mail', 'Send the confirmation by email')} />
      </div>
    </Modal>
  );
}
