'use client';

import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, Bell, CalendarClock, Mail, Pencil, RotateCcw, Save, Send, ShieldCheck, ShoppingBag, UserRound, X } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { cx } from '@/lib/format';
import { useDebounce } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import type { Paged } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Column, DataTable } from '@/components/ui/data-table';
import { Badge, ErrorState, PageLoader } from '@/components/ui/feedback';
import { Field, Input, Switch, Textarea } from '@/components/ui/form';
import { FilterBar, PageHeader, Pagination, Section, Tabs } from '@/components/ui/layout-bits';
import { useContentLocales } from '@/components/ui/localized-input';
import { useConfirm } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';

interface Template { id: string | null; key: string; subject: Record<string, string>; html: Record<string, string>; push?: Record<string, { title: string; body: string }> | null; isActive: boolean; isDefault?: boolean }
interface Log { id: string; to: string; templateKey: string; subject: string; status: string; error: string | null; createdAt: string }

const GROUPS = ['auth', 'order', 'appointment', 'waitlist', 'stock', 'cart', 'newsletter', 'staff', 'admin'] as const;
type Group = (typeof GROUPS)[number];
const groupOf = (key: string): Group => (GROUPS.find((g) => key === g || key.startsWith(`${g}.`)) ?? 'auth');

export default function EmailsPage() {
  const { t } = useI18n();
  const [tab, setTab] = useState<'templates' | 'logs'>('templates');
  const [current, setCurrent] = useState<string | null>(null);
  return (
    <>
      <PageHeader title={t('E-mails et notifications', 'Emails and notifications')} description={t('Modifiez le texte de chaque message envoyé à vos clientes (et à vous), en français et en anglais, avec aperçu en direct.', 'Edit the wording of each message sent to your customers (and to you), with a live preview.')} />
      {!current && <Tabs value={tab} onChange={setTab} tabs={[{ key: 'templates', label: t('Modèles', 'Templates'), icon: Mail }, { key: 'logs', label: t('Journal d’envoi', 'Send log'), icon: ShieldCheck }]} />}
      <div className={current ? '' : 'mt-5'}>
        {current ? <TemplateEditor tkey={current} onBack={() => setCurrent(null)} /> : tab === 'templates' ? <TemplateList onOpen={setCurrent} /> : <Logs />}
      </div>
    </>
  );
}

function TemplateList({ onOpen }: { onOpen: (key: string) => void }) {
  const { t, L } = useI18n();
  const { defaultLocale } = useContentLocales();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['admin', 'email-templates'], queryFn: () => api.get<Template[]>('/admin/email-templates') });
  const labels: Record<Group, { label: string; icon: typeof Mail }> = {
    auth: { label: t('Compte et connexion', 'Account and sign-in'), icon: UserRound },
    order: { label: t('Commandes', 'Orders'), icon: ShoppingBag },
    appointment: { label: t('Rendez-vous', 'Appointments'), icon: CalendarClock },
    waitlist: { label: t('Liste d’attente', 'Waitlist'), icon: CalendarClock },
    stock: { label: t('Stock', 'Stock'), icon: Bell },
    cart: { label: t('Panier', 'Cart'), icon: ShoppingBag },
    newsletter: { label: 'Newsletter', icon: Mail },
    staff: { label: t('Équipe', 'Team'), icon: UserRound },
    admin: { label: t('Alertes pour vous', 'Alerts for you'), icon: Bell },
  };
  const grouped = useMemo(() => {
    const map = new Map<Group, Template[]>();
    (data ?? []).forEach((tpl) => { const g = groupOf(tpl.key); map.set(g, [...(map.get(g) ?? []), tpl]); });
    return GROUPS.filter((g) => map.has(g)).map((g) => ({ g, items: map.get(g)! }));
  }, [data]);
  if (isError) return <ErrorState onRetry={() => refetch()} />;
  if (isLoading) return <PageLoader />;
  return (
    <div className="space-y-8">
      {grouped.map(({ g, items }) => {
        const Icon = labels[g].icon;
        return (
          <section key={g}>
            <h2 className="mb-3 flex items-center gap-2 font-display text-lg"><Icon className="h-5 w-5 text-primary" />{labels[g].label}</h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {items.map((tpl, i) => (
                <motion.button key={tpl.key} type="button" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.03 }} whileHover={{ y: -3 }} onClick={() => onOpen(tpl.key)} className={cx('card flex flex-col gap-2 p-4 text-left transition-shadow hover:shadow-lg', !tpl.isActive && 'opacity-60')}>
                  <div className="flex items-center justify-between gap-2"><code className="truncate text-xs text-muted">{tpl.key}</code>{!tpl.isActive ? <Badge>{t('Désactivé', 'Off')}</Badge> : tpl.isDefault ? <Badge tone="neutral">{t('Par défaut', 'Default')}</Badge> : <Badge tone="primary">{t('Personnalisé', 'Customised')}</Badge>}</div>
                  <p className="line-clamp-2 font-medium">{tpl.subject?.[defaultLocale] ?? L(tpl.subject)}</p>
                </motion.button>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function TemplateEditor({ tkey, onBack }: { tkey: string; onBack: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const { locales, defaultLocale } = useContentLocales();
  const [locale, setLocale] = useState(defaultLocale);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<Template | null>(null);
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['admin', 'email-template', tkey], queryFn: () => api.get<Template>(`/admin/email-templates/${tkey}`) });
  useEffect(() => { if (data) setForm({ ...data, push: data.push ?? {} }); }, [data]);

  const subject = useDebounce(form?.subject?.[locale] ?? '', 500);
  const html = useDebounce(form?.html?.[locale] ?? '', 500);
  const preview = useQuery({
    queryKey: ['admin', 'email-preview', tkey, locale, subject, html],
    queryFn: () => api.post<{ subject: string; html: string }>(`/admin/email-templates/${tkey}/preview`, { locale, subject, html }),
    enabled: !!form, retry: false, placeholderData: (p) => p,
  });

  const refresh = () => { qc.invalidateQueries({ queryKey: ['admin', 'email-templates'] }); qc.invalidateQueries({ queryKey: ['admin', 'email-template', tkey] }); };
  const save = useMutation({
    mutationFn: () => api.put(`/admin/email-templates/${tkey}`, { subject: form!.subject, html: form!.html, push: form!.push ?? {}, isActive: form!.isActive }),
    onSuccess: () => { toast.success(t('Modèle enregistré', 'Template saved')); setEditing(false); refresh(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const reset = useMutation({ mutationFn: () => api.post(`/admin/email-templates/${tkey}/reset`), onSuccess: () => { toast.success(t('Modèle d’origine restauré', 'Original template restored')); setEditing(false); refresh(); }, onError: (e) => toast.error(errorMessage(e)) });
  const test = useMutation({ mutationFn: () => api.post<{ sentTo: string }>(`/admin/email-templates/${tkey}/test`, { locale }), onSuccess: (r) => toast.success(t(`E-mail de test envoyé à ${r.sentTo}`, `Test email sent to ${r.sentTo}`)), onError: (e) => toast.error(errorMessage(e)) });

  if (isError) return <ErrorState onRetry={() => refetch()} />;
  if (isLoading || !form) return <PageLoader />;
  const setLoc = (field: 'subject' | 'html', v: string) => setForm({ ...form, [field]: { ...form[field], [locale]: v } });
  const push = form.push?.[locale] ?? { title: '', body: '' };
  const hasPush = !!data?.push && Object.keys(data.push).length > 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" icon={ArrowLeft} onClick={onBack}>{t('Tous les modèles', 'All templates')}</Button>
        <code className="rounded-lg bg-soft px-2 py-1 text-xs">{tkey}</code>
        {data?.isDefault && <Badge>{t('Modèle par défaut', 'Default template')}</Badge>}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" icon={Send} loading={test.isPending} onClick={() => test.mutate()}>{t('M’envoyer un test', 'Send me a test')}</Button>
          {!data?.isDefault && <Button variant="ghost" size="sm" icon={RotateCcw} onClick={async () => { if (await confirm({ title: t('Restaurer le modèle d’origine ?', 'Restore the original template?'), message: t('Vos modifications seront perdues.', 'Your changes will be lost.'), danger: true })) reset.mutate(); }}>{t('Restaurer', 'Restore')}</Button>}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {locales.map((l) => (
          <button key={l} type="button" onClick={() => setLocale(l)} className={cx('rounded-full px-4 py-1.5 text-sm font-medium transition-colors', locale === l ? 'bg-primary text-white' : 'bg-soft text-muted hover:text-ink')}>{l.toUpperCase()}{!form.html?.[l]?.trim() && <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-warn" />}</button>
        ))}
        <div className="ml-auto"><Switch checked={form.isActive} disabled={!editing} onChange={(v) => setForm({ ...form, isActive: v })} label={t('Envoi activé', 'Sending enabled')} /></div>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <fieldset disabled={!editing} className="min-w-0 space-y-5 border-0 p-0">
          <Section title={t('Contenu', 'Content')} description={t('Variables : {{customer.firstName}}, {{order.number}}, {{#button url}}Libellé{{/button}}…', 'Variables: {{customer.firstName}}, {{order.number}}, {{#button url}}Label{{/button}}…')}>
            <div className="space-y-4">
              <Field label={t('Objet', 'Subject')}><Input value={form.subject?.[locale] ?? ''} onChange={(e) => setLoc('subject', e.target.value)} /></Field>
              <Field label={t('Message (HTML)', 'Message (HTML)')}><Textarea rows={16} className="font-mono text-xs" value={form.html?.[locale] ?? ''} onChange={(e) => setLoc('html', e.target.value)} /></Field>
            </div>
          </Section>
          {hasPush && (
            <Section title={t('Notification push', 'Push notification')}>
              <div className="space-y-4">
                <Field label={t('Titre', 'Title')}><Input value={push.title} onChange={(e) => setForm({ ...form, push: { ...form.push, [locale]: { ...push, title: e.target.value } } })} /></Field>
                <Field label={t('Texte', 'Text')}><Textarea rows={2} value={push.body} onChange={(e) => setForm({ ...form, push: { ...form.push, [locale]: { ...push, body: e.target.value } } })} /></Field>
              </div>
            </Section>
          )}
        </fieldset>
        <Section title={t('Aperçu en direct', 'Live preview')} description={t('Avec des données fictives.', 'With sample data.')} padded={false} className="xl:sticky xl:top-20 xl:self-start">
          <div className="space-y-2 p-4">
            <p className="truncate text-sm"><span className="text-muted">{t('Objet', 'Subject')} : </span><strong>{preview.data?.subject ?? '…'}</strong></p>
            {preview.isError ? <p className="rounded-xl bg-bad/10 p-3 text-sm text-bad">{errorMessage(preview.error)}</p> : (
              <iframe title="preview" sandbox="" srcDoc={preview.data?.html ?? ''} className="h-[560px] w-full rounded-2xl border border-line bg-white" />
            )}
          </div>
        </Section>
      </div>

      <div className="sticky bottom-3 z-20 flex justify-end">
        <div className="card flex items-center gap-2 p-2 shadow-xl">
          <AnimatePresence mode="wait">
            {editing ? (
              <motion.div key="e" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex gap-2">
                <Button variant="ghost" icon={X} onClick={() => { if (data) setForm({ ...data, push: data.push ?? {} }); setEditing(false); }}>{t('Annuler', 'Cancel')}</Button>
                <Button icon={Save} loading={save.isPending} onClick={() => save.mutate()}>{t('Enregistrer', 'Save')}</Button>
              </motion.div>
            ) : <motion.div key="v" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}><Button icon={Pencil} onClick={() => setEditing(true)}>{t('Modifier', 'Edit')}</Button></motion.div>}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

function Logs() {
  const { t, dateTime } = useI18n();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const search = useDebounce(q, 300);
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['admin', 'email-logs', search, page], queryFn: () => api.get<Paged<Log>>('/admin/email-templates/logs', { q: search || undefined, page, pageSize: 20 }), placeholderData: (p) => p });
  const columns: Column<Log>[] = [
    { key: 'to', header: t('Destinataire', 'Recipient'), primary: true, cell: (r) => r.to },
    { key: 'subject', header: t('Objet', 'Subject'), noLabel: true, cell: (r) => <span className="line-clamp-1">{r.subject}</span> },
    { key: 'tpl', header: t('Modèle', 'Template'), hideOnMobile: true, cell: (r) => <code className="text-xs">{r.templateKey}</code> },
    { key: 'status', header: t('Statut', 'Status'), corner: true, cell: (r) => <Badge tone={r.status === 'SENT' ? 'success' : r.status === 'FAILED' ? 'danger' : 'neutral'}>{r.status === 'SENT' ? t('Envoyé', 'Sent') : r.status === 'FAILED' ? t('Échec', 'Failed') : r.status}</Badge> },
    { key: 'date', header: 'Date', align: 'right', noLabel: true, cell: (r) => <span className="text-muted">{dateTime(r.createdAt)}</span> },
  ];
  if (isError) return <ErrorState onRetry={() => refetch()} />;
  return (
    <div className="space-y-4">
      <FilterBar search={q} onSearch={(v) => { setQ(v); setPage(1); }} placeholder={t('Adresse ou modèle…', 'Address or template…')} />
      <DataTable columns={columns} rows={data?.items} rowKey={(r) => r.id} loading={isLoading} />
      {data && <Pagination page={data.page} pageCount={data.pageCount} total={data.total} onPage={setPage} />}
    </div>
  );
}
