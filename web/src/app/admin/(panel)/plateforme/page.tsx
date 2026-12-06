'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Building2, Plus, Rocket, ShieldCheck, ShoppingBag, Store, Users, Wallet } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { slugify } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import type { Paged } from '@/lib/types';
import { StatCard } from '@/components/ui/layout-bits';
import { Button } from '@/components/ui/button';
import { Badge, EmptyState, ErrorState, SkeletonCards } from '@/components/ui/feedback';
import { Field, Input, Select } from '@/components/ui/form';
import { PageHeader, SearchInput, Tabs } from '@/components/ui/layout-bits';
import { Modal } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';
import { useDebounce } from '@/lib/hooks';
import { statusTone, type TenantRow } from '@/components/admin/platform-types';

interface Stats { tenants: number; activeTenants: number; customers: number; orders: number; revenueCents: number; appointments: number }

export default function PlatformPage() {
  const { t, money, date } = useI18n();
  const { isSuperAdmin } = useAuth();
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const [status, setStatus] = useState<'ALL' | TenantRow['status']>('ALL');
  const [q, setQ] = useState('');
  const search = useDebounce(q, 300);
  const [create, setCreate] = useState<{ name: string; slug: string; ownerEmail: string; ownerFirstName: string; ownerLastName: string; domain: string; defaultLocale: string; currency: string; timezone: string } | null>(null);
  const stats = useQuery({ queryKey: ['platform', 'stats'], queryFn: () => api.get<Stats>('/platform/stats'), enabled: isSuperAdmin });
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['platform', 'tenants', status, search], queryFn: () => api.get<Paged<TenantRow>>('/platform/tenants', { status: status === 'ALL' ? undefined : status, q: search || undefined, pageSize: 60 }), enabled: isSuperAdmin });
  const make = useMutation({
    mutationFn: (v: NonNullable<typeof create>) => {
      if (!v.name.trim()) throw new Error(t('Le nom de la boutique est obligatoire', 'Shop name is required'));
      if (!/^\S+@\S+\.\S+$/.test(v.ownerEmail)) throw new Error(t('E-mail de la propriétaire invalide', 'Invalid owner email'));
      return api.post<TenantRow>('/platform/tenants', { name: v.name.trim(), slug: v.slug.trim() || undefined, ownerEmail: v.ownerEmail.trim(), ownerFirstName: v.ownerFirstName.trim() || undefined, ownerLastName: v.ownerLastName.trim() || undefined, domain: v.domain.trim() || undefined, defaultLocale: v.defaultLocale, currency: v.currency.toUpperCase(), timezone: v.timezone.trim() || undefined });
    },
    onSuccess: (tenant) => { toast.success(t('Boutique créée : la propriétaire reçoit son invitation', 'Shop created: the owner receives her invitation')); setCreate(null); qc.invalidateQueries({ queryKey: ['platform'] }); router.push(`/admin/plateforme/${tenant.id}`); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (!isSuperAdmin) return <div className="card"><EmptyState icon={ShieldCheck} title={t('Réservé à la super-administration', 'Super admins only')} /></div>;
  const s = stats.data;
  return (
    <>
      <PageHeader title={t('Plateforme', 'Platform')} description={t('Toutes les boutiques hébergées : chaque cliente a son site, son admin, son thème et son domaine.', 'Every hosted shop: each client has her own site, admin, theme and domain.')} actions={<Button icon={Plus} onClick={() => setCreate({ name: '', slug: '', ownerEmail: '', ownerFirstName: '', ownerLastName: '', domain: '', defaultLocale: 'fr', currency: 'EUR', timezone: 'Europe/Paris' })}>{t('Nouvelle boutique', 'New shop')}</Button>} />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard icon={Store} label={t('Boutiques', 'Shops')} value={s?.tenants ?? 0} hint={`${s?.activeTenants ?? 0} ${t('actives', 'active')}`} />
        <StatCard icon={Users} label={t('Clientes finales', 'End customers')} value={s?.customers ?? 0} />
        <StatCard icon={ShoppingBag} label={t('Commandes', 'Orders')} value={s?.orders ?? 0} />
        <StatCard icon={Wallet} label={t('Volume d’affaires', 'Revenue')} value={s?.revenueCents ?? 0} format={(n) => money(n)} />
        <StatCard icon={Rocket} label={t('Rendez-vous', 'Appointments')} value={s?.appointments ?? 0} />
      </div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Tabs value={status} onChange={setStatus} tabs={[{ key: 'ALL', label: t('Toutes', 'All') }, { key: 'ACTIVE', label: t('Actives', 'Active') }, { key: 'ONBOARDING', label: t('En démarrage', 'Onboarding') }, { key: 'SUSPENDED', label: t('Suspendues', 'Suspended') }]} />
        <SearchInput value={q} onChange={setQ} placeholder={t('Nom ou identifiant…', 'Name or slug…')} className="w-full sm:w-64" />
      </div>
      {isError ? <ErrorState onRetry={() => refetch()} /> : isLoading ? <SkeletonCards count={3} /> : !data?.items.length ? <div className="card"><EmptyState icon={Building2} title={t('Aucune boutique', 'No shops')} /></div> : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {data.items.map((tn, i) => (
            <motion.div key={tn.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 10) * 0.04 }} whileHover={{ y: -3 }}>
              <Link href={`/admin/plateforme/${tn.id}`} className="card flex h-full flex-col gap-3 p-5 transition-shadow hover:shadow-lg">
                <div className="flex items-start justify-between gap-2">
                  <span className="grid h-11 w-11 place-items-center rounded-2xl bg-primary/10 font-display text-lg text-primary">{tn.name.slice(0, 1)}</span>
                  <Badge tone={statusTone[tn.status]}>{tn.status === 'ACTIVE' ? t('Active', 'Active') : tn.status === 'SUSPENDED' ? t('Suspendue', 'Suspended') : t('En démarrage', 'Onboarding')}</Badge>
                </div>
                <div className="min-w-0"><h3 className="truncate font-display text-lg">{tn.name}</h3><p className="truncate text-xs text-muted">{tn.domains.find((d) => d.isPrimary)?.domain ?? tn.domains[0]?.domain ?? tn.slug}</p></div>
                <div className="mt-auto grid grid-cols-4 gap-1 border-t border-line pt-3 text-center text-xs text-muted">
                  <span><strong className="block text-base text-ink">{tn.counts.users}</strong>{t('clientes', 'users')}</span>
                  <span><strong className="block text-base text-ink">{tn.counts.orders}</strong>{t('cmd.', 'orders')}</span>
                  <span><strong className="block text-base text-ink">{tn.counts.products}</strong>{t('prod.', 'prod.')}</span>
                  <span><strong className="block text-base text-ink">{tn.counts.services}</strong>{t('prest.', 'svc.')}</span>
                </div>
                <p className="text-[11px] text-muted">{t('Créée le', 'Created')} {date(tn.createdAt)}</p>
              </Link>
            </motion.div>
          ))}
        </div>
      )}

      <Modal open={!!create} onClose={() => setCreate(null)} title={t('Nouvelle boutique', 'New shop')} description={t('Le site est livré complet (pages, tarifs, e-mails, thème). La propriétaire reçoit une invitation pour créer son mot de passe.', 'The site ships complete (pages, rates, emails, theme). The owner gets an invitation to set her password.')} size="lg"
        footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setCreate(null)}>{t('Annuler', 'Cancel')}</Button><Button icon={Rocket} loading={make.isPending} onClick={() => create && make.mutate(create)}>{t('Créer la boutique', 'Create shop')}</Button></div>}>
        {create && (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('Nom de la boutique', 'Shop name')} required><Input value={create.name} onChange={(e) => setCreate({ ...create, name: e.target.value, slug: create.slug === slugify(create.name) ? slugify(e.target.value) : create.slug })} autoFocus /></Field>
              <Field label={t('Identifiant', 'Slug')} hint={t('Lettres minuscules et tirets.', 'Lowercase letters and dashes.')}><Input value={create.slug} onChange={(e) => setCreate({ ...create, slug: e.target.value })} placeholder={slugify(create.name) || 'ma-boutique'} /></Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('E-mail de la propriétaire', 'Owner email')} required><Input type="email" value={create.ownerEmail} onChange={(e) => setCreate({ ...create, ownerEmail: e.target.value })} /></Field>
              <Field label={t('Domaine', 'Domain')} hint={t('Facultatif, ex. lessoinsdasma.fr', 'Optional, e.g. myshop.com')}><Input value={create.domain} onChange={(e) => setCreate({ ...create, domain: e.target.value })} /></Field>
              <Field label={t('Prénom', 'First name')}><Input value={create.ownerFirstName} onChange={(e) => setCreate({ ...create, ownerFirstName: e.target.value })} /></Field>
              <Field label={t('Nom', 'Last name')}><Input value={create.ownerLastName} onChange={(e) => setCreate({ ...create, ownerLastName: e.target.value })} /></Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={t('Langue', 'Language')}><Select value={create.defaultLocale} onChange={(e) => setCreate({ ...create, defaultLocale: e.target.value })}><option value="fr">Français</option><option value="en">English</option></Select></Field>
              <Field label={t('Devise', 'Currency')}><Select value={create.currency} onChange={(e) => setCreate({ ...create, currency: e.target.value })}>{['EUR', 'USD', 'GBP', 'CHF', 'CAD', 'XOF', 'GNF', 'MAD'].map((c) => <option key={c}>{c}</option>)}</Select></Field>
              <Field label={t('Fuseau horaire', 'Time zone')}><Input value={create.timezone} onChange={(e) => setCreate({ ...create, timezone: e.target.value })} /></Field>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
