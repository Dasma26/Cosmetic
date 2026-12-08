'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, Gift, Mail, MapPin, Phone, ShoppingBag, Star } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { appointmentStatusMeta, orderStatusMeta } from '@/lib/status';
import type { Address, Localized } from '@/lib/types';
import { Avatar } from '@/components/brand/brand';
import { Info } from '@/components/admin/bits';
import { Badge, ErrorState, PageLoader } from '@/components/ui/feedback';
import { EditableSection } from '@/components/ui/editable-section';
import { Field, Textarea } from '@/components/ui/form';
import { PageHeader, Section, StatCard } from '@/components/ui/layout-bits';
import type { CustomerRow } from '@/components/admin/customer-types';

interface Detail extends CustomerRow {
  civility: string | null;
  adminNotes: string | null;
  loyaltyPoints: number;
  addresses: Address[];
  orders: { id: string; number: string; status: string; paymentStatus: string; totalCents: number; createdAt: string }[];
  appointments: { id: string; number: string; startAt: string; status: string; priceCents: number; collectedCents?: number; service: { name: Localized } }[];
  appointmentSummary: { total: number; completed: number; noShows: number; cancelled: number };
  reviewsCount: number;
}

export default function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { t, L, money, date, dateTime } = useI18n();
  const qc = useQueryClient();
  const { can } = useAuth();
  const [notes, setNotes] = useState<string | null>(null);
  const { data: c, isLoading, isError, refetch } = useQuery({ queryKey: ['admin', 'customer', id], queryFn: () => api.get<Detail>(`/admin/customers/${id}`) });
  if (isError) return <ErrorState onRetry={() => refetch()} />;
  if (isLoading || !c) return <PageLoader />;
  const name = [c.civility, c.firstName, c.lastName].filter(Boolean).join(' ') || c.email;

  return (
    <>
      <PageHeader back={{ href: '/admin/clientes', label: t('Clientes', 'Customers') }} title={<span className="flex items-center gap-3"><Avatar name={name} className="h-12 w-12 text-base" />{name}</span>} description={`${t('Inscrite le', 'Joined')} ${date(c.createdAt)}${c.lastLoginAt ? ` · ${t('dernière connexion', 'last login')} ${dateTime(c.lastLoginAt)}` : ''}`} />
      <div className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard label={t('Commandes', 'Orders')} value={c.ordersCount} icon={ShoppingBag} />
        <StatCard label={t('Total dépensé', 'Total spent')} value={c.spentCents} format={(n) => money(n)} icon={Gift} delay={0.05} />
        <StatCard label={t('Rendez-vous réalisés', 'Completed appointments')} value={c.appointmentSummary.completed} icon={CalendarDays} hint={c.appointmentSummary.noShows ? `${c.appointmentSummary.noShows} ${t('absence(s)', 'no-show(s)')}` : undefined} delay={0.1} />
        <StatCard label={t('Points fidélité', 'Loyalty points')} value={c.loyaltyPoints} icon={Star} hint={`${c.reviewsCount} ${t('avis', 'review(s)')}`} delay={0.15} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <Section title={t('Commandes', 'Orders')} padded={false}>
            {!c.orders.length ? <p className="p-5 text-sm text-muted">{t('Aucune commande.', 'No orders.')}</p> : (
              <ul className="divide-y divide-line/70">
                {c.orders.map((o) => { const m = orderStatusMeta(o.status, t); return (
                  <li key={o.id}><Link href={`/admin/commandes/${o.id}`} className="flex items-center gap-3 px-5 py-3 transition hover:bg-soft/60"><span className="flex-1"><span className="block font-medium">{o.number}</span><span className="text-xs text-muted">{date(o.createdAt)}</span></span><Badge tone={m.tone}>{m.label}</Badge><span className="w-24 text-right font-semibold">{money(o.totalCents)}</span></Link></li>
                ); })}
              </ul>
            )}
          </Section>
          <Section title={t('Rendez-vous', 'Appointments')} padded={false}>
            {!c.appointments.length ? <p className="p-5 text-sm text-muted">{t('Aucun rendez-vous.', 'No appointments.')}</p> : (
              <ul className="divide-y divide-line/70">
                {c.appointments.map((a) => { const m = appointmentStatusMeta(a.status, t); return (
                  <li key={a.id}><Link href={`/admin/agenda?open=${a.id}`} className="flex items-center gap-3 px-5 py-3 transition hover:bg-soft/60"><span className="min-w-0 flex-1"><span className="block truncate font-medium">{L(a.service.name)}</span><span className="text-xs text-muted">{dateTime(a.startAt)}</span></span><Badge tone={m.tone}>{m.label}</Badge><span className="w-24 text-right"><span className="block">{money(a.priceCents)}</span>{!!a.collectedCents && <span className="block text-xs text-ok">{t('encaissé', 'collected')} {money(a.collectedCents)}</span>}</span></Link></li>
                ); })}
              </ul>
            )}
          </Section>
        </div>

        <div className="space-y-6">
          <Section title={t('Coordonnées', 'Contact')}>
            <dl className="space-y-3">
              <Info label="E-mail"><a href={`mailto:${c.email}`} className="inline-flex items-center gap-1.5 text-primary hover:underline"><Mail className="h-4 w-4" />{c.email}</a></Info>
              <Info label={t('Téléphone', 'Phone')}>{c.phone ? <a href={`tel:${c.phone}`} className="inline-flex items-center gap-1.5 text-primary hover:underline"><Phone className="h-4 w-4" />{c.phone}</a> : null}</Info>
              <Info label={t('Langue', 'Language')}>{c.locale.toUpperCase()}</Info>
              <Info label="Newsletter">{c.marketingConsent ? t('Inscrite', 'Subscribed') : t('Non inscrite', 'Not subscribed')}</Info>
              <Info label={t('E-mail vérifié', 'Email verified')}>{c.emailVerified ? t('Oui', 'Yes') : t('Non', 'No')}</Info>
            </dl>
          </Section>
          <Section title={t('Adresses', 'Addresses')}>
            {!c.addresses.length ? <p className="text-sm text-muted">{t('Aucune adresse enregistrée.', 'No saved address.')}</p> : (
              <ul className="space-y-3">
                {c.addresses.map((a) => (
                  <li key={a.id} className="flex gap-3 text-sm"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted" /><address className="not-italic leading-relaxed">{a.firstName} {a.lastName}<br />{a.line1}{a.line2 ? `, ${a.line2}` : ''}<br />{a.postalCode} {a.city}, {a.country}{a.isDefaultShipping && <Badge className="ml-2" tone="primary">{t('Livraison', 'Shipping')}</Badge>}</address></li>
                ))}
              </ul>
            )}
          </Section>
          {can('customers') && (
            <EditableSection title={t('Notes privées', 'Private notes')} description={t("Visibles uniquement par l'équipe.", 'Visible to the team only.')} onCancel={() => setNotes(null)} onSave={async () => { await api.patch(`/admin/customers/${id}/notes`, { adminNotes: notes ?? c.adminNotes ?? '' }); await qc.invalidateQueries({ queryKey: ['admin', 'customer', id] }); setNotes(null); }}>
              <Field><Textarea rows={5} value={notes ?? c.adminNotes ?? ''} onChange={(e) => setNotes(e.target.value)} placeholder={t('Type de cheveux, préférences, allergies connues…', 'Hair type, preferences, known sensitivities…')} /></Field>
            </EditableSection>
          )}
        </div>
      </div>
    </>
  );
}
