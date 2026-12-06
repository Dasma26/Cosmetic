'use client';

import { use, useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Globe, Plus, Star, Trash2 } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { Button } from '@/components/ui/button';
import { EditableSection } from '@/components/ui/editable-section';
import { Badge, EmptyState, ErrorState, PageLoader } from '@/components/ui/feedback';
import { Field, Input, SegmentedControl, Select, Switch } from '@/components/ui/form';
import { PageHeader, Section } from '@/components/ui/layout-bits';
import { useConfirm } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';
import { statusTone, type TenantRow } from '@/components/admin/platform-types';

interface Detail extends TenantRow { revenueCents: number; admins: { id: string; email: string; firstName: string | null; lastName: string | null; lastLoginAt: string | null; deletedAt: string | null }[] }

export default function TenantPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { t, money, date } = useI18n();
  const { isSuperAdmin } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [form, setForm] = useState({ name: '', status: 'ACTIVE' as TenantRow['status'], currency: 'EUR', timezone: '', stripeAccountId: '', modules: {} as Record<string, boolean> });
  const [domain, setDomain] = useState('');
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['platform', 'tenant', id], queryFn: () => api.get<Detail>(`/platform/tenants/${id}`), enabled: isSuperAdmin });
  const reset = (d?: Detail) => d && setForm({ name: d.name, status: d.status, currency: d.currency, timezone: d.timezone, stripeAccountId: d.stripeAccountId ?? '', modules: d.modules ?? {} });
  useEffect(() => reset(data), [data]);
  const done = () => { qc.invalidateQueries({ queryKey: ['platform'] }); };
  const err = (e: unknown) => toast.error(errorMessage(e));

  const save = async () => {
    await api.patch(`/platform/tenants/${id}`, { name: form.name.trim(), status: form.status, currency: form.currency.toUpperCase(), timezone: form.timezone.trim() || undefined, stripeAccountId: form.stripeAccountId.trim() || null, modules: form.modules });
    done();
  };
  const addDomain = useMutation({ mutationFn: () => api.post(`/platform/tenants/${id}/domains`, { domain: domain.trim(), isPrimary: !data?.domains.length }), onSuccess: () => { setDomain(''); toast.success(t('Domaine ajouté', 'Domain added')); done(); }, onError: err });
  const primary = useMutation({ mutationFn: (d: string) => api.post(`/platform/tenants/${id}/domains/${d}/primary`), onSuccess: done, onError: err });
  const removeDomain = useMutation({ mutationFn: (d: string) => api.del(`/platform/tenants/${id}/domains/${d}`), onSuccess: () => { toast.success(t('Domaine retiré', 'Domain removed')); done(); }, onError: err });

  if (!isSuperAdmin) return <div className="card"><EmptyState title={t('Réservé à la super-administration', 'Super admins only')} /></div>;
  if (isError) return <ErrorState onRetry={() => refetch()} />;
  if (isLoading || !data) return <PageLoader />;
  const modules: [string, string, string][] = [['shop', 'Boutique en ligne', 'Online shop'], ['booking', 'Rendez-vous', 'Appointments'], ['reviews', 'Avis', 'Reviews'], ['newsletter', 'Newsletter', 'Newsletter'], ['blog', 'Blog', 'Blog']];

  return (
    <>
      <PageHeader back={{ href: '/admin/plateforme', label: t('Toutes les boutiques', 'All shops') }} title={data.name} eyebrow={<Badge tone={statusTone[data.status]}>{data.status}</Badge>} description={`${data.slug} · ${t('créée le', 'created')} ${date(data.createdAt)}`} />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-5">
        {([['Clientes', 'Customers', data.counts.users], ['Commandes', 'Orders', data.counts.orders], ['Produits', 'Products', data.counts.products], ['Prestations', 'Services', data.counts.services]] as const).map(([fr, en, v], i) => (
          <motion.div key={fr} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} className="card p-4"><p className="text-xs text-muted">{t(fr, en)}</p><p className="font-display text-2xl">{v}</p></motion.div>
        ))}
        <div className="card col-span-2 p-4 md:col-span-1"><p className="text-xs text-muted">{t('Chiffre d’affaires', 'Revenue')}</p><p className="font-display text-2xl">{money(data.revenueCents, data.currency)}</p></div>
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <EditableSection title={t('Réglages de la boutique', 'Shop settings')} onSave={save} onCancel={() => reset(data)}>
          <div className="space-y-4">
            <Field label={t('Nom', 'Name')}><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label={t('Statut', 'Status')}><SegmentedControl value={form.status} onChange={(v) => setForm({ ...form, status: v })} options={[{ value: 'ACTIVE', label: t('Active', 'Active') }, { value: 'ONBOARDING', label: t('Démarrage', 'Onboarding') }, { value: 'SUSPENDED', label: t('Suspendue', 'Suspended') }]} /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('Devise', 'Currency')}><Select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>{Array.from(new Set([form.currency, 'EUR', 'USD', 'GBP', 'CHF', 'CAD', 'XOF', 'GNF', 'MAD'])).map((c) => <option key={c}>{c}</option>)}</Select></Field>
              <Field label={t('Fuseau horaire', 'Time zone')}><Input value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })} /></Field>
            </div>
            <Field label={t('Compte Stripe Connect', 'Stripe Connect account')} hint="acct_…"><Input value={form.stripeAccountId} onChange={(e) => setForm({ ...form, stripeAccountId: e.target.value })} /></Field>
            <div className="grid gap-3 sm:grid-cols-2">{modules.map(([k, fr, en]) => <Switch key={k} checked={!!form.modules[k]} onChange={(v) => setForm({ ...form, modules: { ...form.modules, [k]: v } })} label={t(fr, en)} />)}</div>
          </div>
        </EditableSection>

        <div className="space-y-6">
          <Section title={t('Domaines', 'Domains')} description={t('Le domaine principal sert dans les e-mails et les liens.', 'The primary domain is used in emails and links.')}>
            <div className="space-y-2">
              {data.domains.map((d) => (
                <div key={d.id} className="flex items-center gap-2 rounded-2xl border border-line p-2.5">
                  <Globe className="h-4 w-4 shrink-0 text-muted" /><span className="min-w-0 flex-1 truncate text-sm">{d.domain}</span>
                  {d.isPrimary ? <Badge tone="primary">{t('Principal', 'Primary')}</Badge> : <Button variant="ghost" size="sm" icon={Star} onClick={() => primary.mutate(d.id)}>{t('Principal', 'Make primary')}</Button>}
                  <Button variant="ghost" size="icon" aria-label="remove" className="text-bad" onClick={async () => { if (await confirm({ title: t('Retirer ce domaine ?', 'Remove this domain?'), danger: true })) removeDomain.mutate(d.id); }}><Trash2 className="h-4 w-4" /></Button>
                </div>
              ))}
              {!data.domains.length && <p className="py-3 text-center text-sm text-muted">{t('Aucun domaine', 'No domain')}</p>}
              <form className="flex gap-2 pt-2" onSubmit={(e) => { e.preventDefault(); if (domain.trim()) addDomain.mutate(); }}>
                <Input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="boutique.exemple.fr" />
                <Button type="submit" icon={Plus} loading={addDomain.isPending}>{t('Ajouter', 'Add')}</Button>
              </form>
            </div>
          </Section>
          <Section title={t('Administratrices', 'Administrators')}>
            <ul className="divide-y divide-line">
              {data.admins.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div className="min-w-0"><p className="truncate font-medium">{`${a.firstName ?? ''} ${a.lastName ?? ''}`.trim() || a.email}</p><p className="truncate text-xs text-muted">{a.email}</p></div>
                  {a.deletedAt ? <Badge tone="danger">{t('Désactivée', 'Disabled')}</Badge> : <span className="shrink-0 text-xs text-muted">{a.lastLoginAt ? date(a.lastLoginAt) : t('Jamais connectée', 'Never signed in')}</span>}
                </li>
              ))}
            </ul>
          </Section>
        </div>
      </div>
    </>
  );
}
