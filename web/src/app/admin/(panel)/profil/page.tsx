'use client';

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { KeyRound, Palette, ShieldCheck, UserRound } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import type { PublicUser } from '@/lib/types';
import { Avatar } from '@/components/brand/brand';
import { DisplaySection, NotificationPrefsSection, PushSection } from '@/components/shared/preferences-panels';
import { PasskeysSection, PasswordSection, SessionsSection, TwoFactorSection } from '@/components/shared/security-panels';
import { Badge } from '@/components/ui/feedback';
import { EditableSection } from '@/components/ui/editable-section';
import { Field, Input } from '@/components/ui/form';
import { PageHeader, Tabs } from '@/components/ui/layout-bits';

export default function AdminProfilePage() {
  const { t, date } = useI18n();
  const { user, setUser } = useAuth();
  const [tab, setTab] = useState<'profile' | 'security' | 'prefs'>('profile');
  const { data, refetch } = useQuery({ queryKey: ['account', 'profile'], queryFn: () => api.get<PublicUser>('/account/profile') });
  const [form, setForm] = useState({ firstName: '', lastName: '', phone: '' });
  const reset = (u: PublicUser | undefined) => u && setForm({ firstName: u.firstName ?? '', lastName: u.lastName ?? '', phone: u.phone ?? '' });
  useEffect(() => reset(data), [data]);
  const save = async () => {
    const updated = await api.patch<PublicUser>('/account/profile', { firstName: form.firstName.trim(), lastName: form.lastName.trim(), phone: form.phone.trim() || undefined });
    setUser(updated);
    await refetch();
  };
  const name = `${data?.firstName ?? ''} ${data?.lastName ?? ''}`.trim() || user?.email || '';
  const roleLabel = user?.role === 'SUPER_ADMIN' ? t('Super-administratrice', 'Super admin') : user?.role === 'ADMIN' ? t('Administratrice', 'Administrator') : t('Équipe', 'Staff');

  return (
    <>
      <PageHeader title={t('Mon compte', 'My account')} />
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="card mb-6 flex flex-wrap items-center gap-4 p-5">
        <Avatar name={name} className="h-16 w-16 text-xl" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-display text-xl">{name}</h2>
          <p className="truncate text-sm text-muted">{user?.email}</p>
        </div>
        <div className="flex flex-wrap gap-2"><Badge tone="primary">{roleLabel}</Badge>{data?.lastLoginAt && <Badge>{t('Dernière connexion', 'Last sign-in')} · {date(data.lastLoginAt)}</Badge>}</div>
      </motion.div>
      <Tabs value={tab} onChange={setTab} tabs={[{ key: 'profile', label: t('Profil', 'Profile'), icon: UserRound }, { key: 'security', label: t('Sécurité', 'Security'), icon: ShieldCheck }, { key: 'prefs', label: t('Préférences', 'Preferences'), icon: Palette }]} />
      <motion.div key={tab} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mt-5 space-y-6">
        {tab === 'profile' && (
          <EditableSection title={t('Informations personnelles', 'Personal information')} onSave={save} onCancel={() => reset(data)}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('Prénom', 'First name')}><Input value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} /></Field>
              <Field label={t('Nom', 'Last name')}><Input value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} /></Field>
              <Field label={t('Téléphone', 'Phone')}><Input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
              <Field label="E-mail" hint={t('Pour changer d’adresse, contactez votre administratrice.', 'To change your address, contact your administrator.')}><Input value={user?.email ?? ''} disabled readOnly /></Field>
            </div>
          </EditableSection>
        )}
        {tab === 'security' && (<><div className="flex items-center gap-2 text-sm text-muted"><KeyRound className="h-4 w-4" />{t('Activez la double authentification : elle protège les données de vos clientes.', 'Turn on two-factor authentication: it protects your customers’ data.')}</div><PasskeysSection /><PasswordSection /><TwoFactorSection /><SessionsSection loginPath="/admin/connexion" /></>)}
        {tab === 'prefs' && (<><DisplaySection /><NotificationPrefsSection categories={['orders', 'appointments', 'stock']} /><PushSection /></>)}
      </motion.div>
    </>
  );
}
