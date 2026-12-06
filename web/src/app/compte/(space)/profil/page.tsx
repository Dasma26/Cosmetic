'use client';

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, MailWarning } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import type { PublicUser } from '@/lib/types';
import { Badge } from '@/components/ui/feedback';
import { EditableSection } from '@/components/ui/editable-section';
import { Field, Input, Select } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/layout-bits';

export default function ProfilePage() {
  const { t, date } = useI18n();
  const { setUser } = useAuth();
  const { data, refetch } = useQuery({ queryKey: ['account', 'profile'], queryFn: () => api.get<PublicUser>('/account/profile') });
  const [form, setForm] = useState({ civility: '', firstName: '', lastName: '', phone: '' });

  const reset = (u: PublicUser | undefined) => u && setForm({ civility: u.civility ?? '', firstName: u.firstName ?? '', lastName: u.lastName ?? '', phone: u.phone ?? '' });
  useEffect(() => reset(data), [data]);

  const save = async () => {
    const updated = await api.patch<PublicUser>('/account/profile', {
      civility: form.civility || undefined,
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      phone: form.phone.trim() || undefined,
    });
    setUser(updated);
    await refetch();
  };

  return (
    <>
      <PageHeader title={t('Mon profil', 'My profile')} description={t('Vos informations personnelles. Cliquez sur « Modifier » pour les changer.', 'Your personal details. Click “Edit” to change them.')} />
      <div className="space-y-6">
        <EditableSection title={t('Informations personnelles', 'Personal information')} onSave={save} onCancel={() => reset(data)}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('Civilité', 'Title')}>
              <Select value={form.civility} onChange={(e) => setForm({ ...form, civility: e.target.value })}>
                <option value="">—</option>
                <option value="Mme">Mme</option>
                <option value="M.">M.</option>
                <option value="Mx">Mx</option>
              </Select>
            </Field>
            <div className="hidden sm:block" />
            <Field label={t('Prénom', 'First name')}>
              <Input value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} autoComplete="given-name" />
            </Field>
            <Field label={t('Nom', 'Last name')}>
              <Input value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} autoComplete="family-name" />
            </Field>
            <Field label={t('Téléphone', 'Phone')} hint={t('Utilisé pour vous joindre au sujet d’un rendez-vous ou d’une livraison.', 'Used to reach you about an appointment or delivery.')}>
              <Input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} autoComplete="tel" placeholder="+33 6 00 00 00 00" />
            </Field>
          </div>
        </EditableSection>

        <section className="card p-5">
          <h2 className="mb-4 text-lg font-semibold">{t('Compte', 'Account')}</h2>
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted">{t('Adresse e-mail', 'Email address')}</dt>
              <dd className="mt-1 flex flex-wrap items-center gap-2 font-medium">
                {data?.email}
                {data &&
                  (data.emailVerifiedAt ? (
                    <Badge tone="success">
                      <BadgeCheck className="h-3.5 w-3.5" />
                      {t('Vérifiée', 'Verified')}
                    </Badge>
                  ) : (
                    <Badge tone="warning">
                      <MailWarning className="h-3.5 w-3.5" />
                      {t('Non vérifiée', 'Not verified')}
                    </Badge>
                  ))}
              </dd>
              <p className="mt-1 text-xs text-muted">{t("Pour changer d'adresse e-mail, contactez-nous.", 'To change your email address, contact us.')}</p>
            </div>
            <div>
              <dt className="text-muted">{t('Membre depuis', 'Member since')}</dt>
              <dd className="mt-1 font-medium">{date(data?.createdAt)}</dd>
            </div>
          </dl>
        </section>
      </div>
    </>
  );
}
