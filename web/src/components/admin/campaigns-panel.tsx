'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, CalendarClock, Copy, Eye, FileText, Image as ImageIcon, Link2, MousePointerClick, Plus, Save, Send, Trash2, UserRound, XCircle } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { cx } from '@/lib/format';
import { useDebounce } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import type { Localized, Paged } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Badge, EmptyState, ErrorState, SkeletonCards, type Tone } from '@/components/ui/feedback';
import { Field, Input, Textarea } from '@/components/ui/form';
import { useContentLocales } from '@/components/ui/localized-input';
import { MediaPicker } from '@/components/ui/media-picker';
import { Pagination } from '@/components/ui/layout-bits';
import { useConfirm } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';

type CampaignStatus = 'DRAFT' | 'SCHEDULED' | 'SENDING' | 'SENT' | 'CANCELLED';
interface Campaign {
  id: string;
  name: string;
  subject: Localized;
  html: Localized;
  status: CampaignStatus;
  scheduledAt: string | null;
  startedAt: string | null;
  sentAt: string | null;
  recipientsTotal: number;
  sentCount: number;
  createdAt: string;
}
interface Audience { total: number; byLocale: Record<string, number> }

const STATUS_TONE: Record<CampaignStatus, Tone> = { DRAFT: 'neutral', SCHEDULED: 'info', SENDING: 'warning', SENT: 'success', CANCELLED: 'danger' };

function useStatusLabel() {
  const { t } = useI18n();
  return (s: CampaignStatus) => ({ DRAFT: t('Brouillon', 'Draft'), SCHEDULED: t('Programmée', 'Scheduled'), SENDING: t('Envoi en cours', 'Sending'), SENT: t('Envoyée', 'Sent'), CANCELLED: t('Annulée', 'Cancelled') })[s];
}

const STARTER = (fr: boolean) =>
  fr
    ? `<h1>Bonjour {{customer.firstName}},</h1>\n<p>Nous avons une belle nouveauté à partager avec vous…</p>\n{{#button webUrl}}Découvrir la boutique{{/button}}`
    : `<h1>Hello {{customer.firstName}},</h1>\n<p>We have something lovely to share with you…</p>\n{{#button webUrl}}Visit the shop{{/button}}`;

const toLocalInput = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

// ─── Composer ───────────────────────────────────────────────────────────────

function Composer({ id, onBack }: { id: string | null; onBack: () => void }) {
  const { t, dateTime } = useI18n();
  const toast = useToast();
  const confirm = useConfirm();
  const qc = useQueryClient();
  const statusLabel = useStatusLabel();
  const { locales, defaultLocale } = useContentLocales();
  const [loc, setLoc] = useState(defaultLocale);
  const [campaignId, setCampaignId] = useState<string | null>(id);
  const [name, setName] = useState('');
  const [subject, setSubject] = useState<Localized>({});
  const [html, setHtml] = useState<Localized>({ [defaultLocale]: STARTER(defaultLocale === 'fr') });
  const [when, setWhen] = useState('');
  const [pickImage, setPickImage] = useState(false);
  const [dirty, setDirty] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);

  const existing = useQuery({ queryKey: ['admin', 'campaign', campaignId], queryFn: () => api.get<Campaign>(`/admin/newsletter/campaigns/${campaignId}`), enabled: !!campaignId });
  const audience = useQuery({ queryKey: ['admin', 'campaign-audience'], queryFn: () => api.get<Audience>('/admin/newsletter/campaigns/audience') });
  const c = existing.data;
  const loaded = useRef(false);
  useEffect(() => {
    if (!c || loaded.current) return;
    loaded.current = true;
    setName(c.name);
    setSubject(c.subject ?? {});
    setHtml(c.html ?? {});
    setWhen(toLocalInput(c.scheduledAt));
  }, [c]);

  const editable = !c || c.status === 'DRAFT' || c.status === 'SCHEDULED';
  const mark = <T,>(fn: (v: T) => void) => (v: T) => {
    fn(v);
    setDirty(true);
  };

  // Aperçu en direct (rendu réel du modèle d'e-mail, avec prénom fictif)
  const draft = useDebounce({ subject, html, loc }, 600);
  const preview = useQuery({
    queryKey: ['admin', 'campaign-preview', draft],
    queryFn: () => api.post<{ subject: string; html: string }>('/admin/newsletter/campaigns/preview', { subject: draft.subject, html: draft.html, locale: draft.loc }),
    enabled: !!(draft.html[draft.loc] || '').trim() && !!(draft.subject[draft.loc] || '').trim(),
    retry: false,
  });

  const payload = () => ({ name: name.trim() || undefined, subject, html });
  const save = useMutation({
    mutationFn: async () => (campaignId ? api.patch<Campaign>(`/admin/newsletter/campaigns/${campaignId}`, payload()) : api.post<Campaign>('/admin/newsletter/campaigns', payload())),
    onSuccess: (r) => {
      setCampaignId(r.id);
      loaded.current = true;
      setDirty(false);
      qc.setQueryData(['admin', 'campaign', r.id], r);
      qc.invalidateQueries({ queryKey: ['admin', 'campaigns'] });
      toast.success(t('Brouillon enregistré', 'Draft saved'));
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const ensureSaved = async () => (dirty || !campaignId ? (await save.mutateAsync()).id : campaignId);

  const test = useMutation({
    mutationFn: async () => {
      const cid = await ensureSaved();
      return api.post<{ sentTo: string }>(`/admin/newsletter/campaigns/${cid}/test`, { locale: loc, subject, html });
    },
    onSuccess: (r) => toast.success(t(`Exemplaire de test envoyé à ${r.sentTo}`, `Test sent to ${r.sentTo}`)),
    onError: (e) => toast.error(errorMessage(e)),
  });

  const send = useMutation({
    mutationFn: async (scheduledAt?: string) => {
      const cid = await ensureSaved();
      return api.post<Campaign>(`/admin/newsletter/campaigns/${cid}/send`, { scheduledAt });
    },
    onSuccess: (r) => {
      qc.setQueryData(['admin', 'campaign', r.id], r);
      qc.invalidateQueries({ queryKey: ['admin', 'campaigns'] });
      toast.success(r.scheduledAt && new Date(r.scheduledAt).getTime() > Date.now() + 60_000 ? t('Campagne programmée', 'Campaign scheduled') : t('Envoi lancé !', 'Sending started!'));
      onBack();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const cancel = useMutation({
    mutationFn: () => api.post<Campaign>(`/admin/newsletter/campaigns/${campaignId}/cancel`),
    onSuccess: (r) => {
      qc.setQueryData(['admin', 'campaign', r.id], r);
      qc.invalidateQueries({ queryKey: ['admin', 'campaigns'] });
      toast.success(t('Envoi annulé', 'Sending cancelled'));
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const insert = (snippet: string) => {
    const el = area.current;
    const cur = html[loc] ?? '';
    const start = el?.selectionStart ?? cur.length;
    const end = el?.selectionEnd ?? cur.length;
    mark(setHtml)({ ...html, [loc]: cur.slice(0, start) + snippet + cur.slice(end) });
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + snippet.length, start + snippet.length);
    });
  };

  const snippets = [
    { icon: UserRound, label: t('Prénom', 'First name'), code: '{{customer.firstName}}' },
    { icon: FileText, label: t('Titre', 'Heading'), code: '<h2>Titre</h2>\n' },
    { icon: MousePointerClick, label: t('Bouton', 'Button'), code: '{{#button webUrl}}Découvrir{{/button}}' },
    { icon: Link2, label: t('Lien boutique', 'Shop link'), code: '<a href="{{webUrl}}/boutique">Voir la boutique</a>' },
  ];

  const total = audience.data?.total ?? 0;
  const askSend = async () => {
    if (await confirm({ title: t('Envoyer la campagne maintenant ?', 'Send the campaign now?'), message: t(`Elle sera envoyée à ${total} abonnée(s) confirmée(s). Cette action est irréversible.`, `It will be sent to ${total} confirmed subscriber(s). This cannot be undone.`), confirmLabel: t('Envoyer', 'Send') })) send.mutate(undefined);
  };
  const askSchedule = async () => {
    if (!when) return toast.warning(t('Choisissez une date et une heure', 'Pick a date and time'));
    const d = new Date(when);
    if (d.getTime() < Date.now() + 5 * 60_000) return toast.warning(t('Choisissez une heure au moins 5 minutes dans le futur', 'Pick a time at least 5 minutes ahead'));
    if (await confirm({ title: t('Programmer l’envoi ?', 'Schedule sending?'), message: t(`Envoi le ${dateTime(d)} à ${total} abonnée(s).`, `Sending on ${dateTime(d)} to ${total} subscriber(s).`), confirmLabel: t('Programmer', 'Schedule') })) send.mutate(d.toISOString());
  };

  if (campaignId && existing.isLoading) return <SkeletonCards count={2} />;

  const progress = c && c.recipientsTotal ? Math.round((c.sentCount / c.recipientsTotal) * 100) : 0;
  const busy = save.isPending || test.isPending || send.isPending;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" icon={ArrowLeft} onClick={async () => { if (dirty && !(await confirm({ title: t('Quitter sans enregistrer ?', 'Leave without saving?'), message: t('Vos modifications seront perdues.', 'Your changes will be lost.'), danger: true }))) return; onBack(); }}>
          {t('Campagnes', 'Campaigns')}
        </Button>
        {c && <Badge tone={STATUS_TONE[c.status]} dot>{statusLabel(c.status)}</Badge>}
        {c?.scheduledAt && c.status === 'SCHEDULED' && <span className="text-sm text-muted">{dateTime(c.scheduledAt)}</span>}
      </div>

      {c && (c.status === 'SENDING' || c.status === 'SENT') && (
        <div className="card p-5">
          <div className="mb-2 flex items-center justify-between text-sm">
            <span className="font-medium">{c.status === 'SENT' ? t('Envoi terminé', 'Sending complete') : t('Envoi en cours…', 'Sending…')}</span>
            <span className="text-muted">{c.sentCount} / {c.recipientsTotal}</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-soft">
            <motion.div className="h-full rounded-full bg-primary" initial={{ width: 0 }} animate={{ width: `${progress}%` }} />
          </div>
          {c.sentAt && <p className="mt-2 text-xs text-muted">{t('Terminé le', 'Finished on')} {dateTime(c.sentAt)}</p>}
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-2">
        <div className="card space-y-4 p-5">
          <Field label={t('Nom interne', 'Internal name')} hint={t('Visible uniquement par vous.', 'Only visible to you.')}>
            <Input value={name} disabled={!editable} onChange={(e) => mark(setName)(e.target.value)} placeholder={t('Ex. Nouveautés de décembre', 'e.g. December news')} maxLength={120} />
          </Field>

          <div className="flex flex-wrap gap-1">
            {locales.map((l) => {
              const filled = !!(subject[l] || '').trim() && !!(html[l] || '').trim();
              return (
                <button key={l} type="button" onClick={() => setLoc(l)} className={cx('relative rounded-full px-3 py-1 text-xs font-semibold uppercase transition', loc === l ? 'bg-primary text-on-primary' : 'bg-soft text-muted hover:text-ink')}>
                  {l}
                  {!filled && <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-warn" />}
                </button>
              );
            })}
            <span className="ml-auto self-center text-xs text-muted">{audience.data?.byLocale?.[loc] ?? 0} {t('abonnée(s) dans cette langue', 'subscriber(s) in this language')}</span>
          </div>

          <Field label={`${t('Objet', 'Subject')} (${loc.toUpperCase()})`} required>
            <Input value={subject[loc] ?? ''} disabled={!editable} onChange={(e) => mark(setSubject)({ ...subject, [loc]: e.target.value })} maxLength={150} placeholder={t('Ex. {{customer.firstName}}, découvrez nos nouveautés', 'e.g. {{customer.firstName}}, discover our news')} />
          </Field>

          <div>
            <div className="mb-2 flex flex-wrap items-center gap-1.5">
              <span className="label !mb-0 mr-1">{`${t('Contenu', 'Content')} (${loc.toUpperCase()})`}</span>
              {editable && snippets.map((s) => (
                <button key={s.label} type="button" onClick={() => insert(s.code)} className="chip cursor-pointer border-line bg-canvas hover:border-primary">
                  <s.icon className="h-3 w-3" />
                  {s.label}
                </button>
              ))}
              {editable && (
                <button type="button" onClick={() => setPickImage(true)} className="chip cursor-pointer border-line bg-canvas hover:border-primary">
                  <ImageIcon className="h-3 w-3" />
                  {t('Image', 'Image')}
                </button>
              )}
              {editable && loc !== defaultLocale && !(html[loc] || '').trim() && (html[defaultLocale] || '').trim() && (
                <button type="button" onClick={() => { mark(setHtml)({ ...html, [loc]: html[defaultLocale] }); mark(setSubject)({ ...subject, [loc]: subject[loc] || subject[defaultLocale] || '' }); }} className="chip cursor-pointer border-primary/40 bg-soft text-primary">
                  <Copy className="h-3 w-3" />
                  {t(`Copier depuis ${defaultLocale.toUpperCase()}`, `Copy from ${defaultLocale.toUpperCase()}`)}
                </button>
              )}
            </div>
            <Textarea ref={area} rows={16} disabled={!editable} value={html[loc] ?? ''} onChange={(e) => mark(setHtml)({ ...html, [loc]: e.target.value })} className="font-mono text-[0.82rem] leading-relaxed" spellCheck={false} />
            <p className="mt-1.5 text-xs text-muted">{t('HTML simple : <h1>, <p>, <strong>, <a>, <img>. Le logo, les couleurs, le pied de page et le lien de désinscription sont ajoutés automatiquement.', 'Simple HTML: <h1>, <p>, <strong>, <a>, <img>. The logo, colours, footer and unsubscribe link are added automatically.')}</p>
          </div>
        </div>

        <div className="card flex flex-col overflow-hidden">
          <div className="flex items-center gap-2 border-b border-line px-5 py-3 text-sm font-medium">
            <Eye className="h-4 w-4 text-primary" />
            {t('Aperçu', 'Preview')}
            {preview.data && <span className="ml-auto max-w-[60%] truncate text-xs font-normal text-muted">{preview.data.subject}</span>}
          </div>
          <div className="flex-1 bg-soft p-3">
            {preview.data ? (
              <iframe title="preview" srcDoc={preview.data.html} sandbox="" className="h-[34rem] w-full rounded-xl bg-white" />
            ) : preview.isError ? (
              <p className="p-6 text-center text-sm text-bad">{errorMessage(preview.error)}</p>
            ) : (
              <p className="p-10 text-center text-sm text-muted">{t('Renseignez l’objet et le contenu pour voir l’aperçu.', 'Fill in the subject and content to see the preview.')}</p>
            )}
          </div>
        </div>
      </div>

      {editable ? (
        <div className="card sticky bottom-3 z-10 flex flex-wrap items-center gap-3 p-4 shadow-xl">
          <Button variant="outline" icon={Save} loading={save.isPending} onClick={() => save.mutate()} disabled={!dirty && !!campaignId}>{t('Enregistrer', 'Save')}</Button>
          <Button variant="outline" icon={Send} loading={test.isPending} onClick={() => test.mutate()}>{t('M’envoyer un test', 'Send me a test')}</Button>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className="input !w-auto" aria-label={t('Date d’envoi', 'Send date')} />
            <Button variant="outline" icon={CalendarClock} disabled={busy} onClick={askSchedule}>{t('Programmer', 'Schedule')}</Button>
            <Button icon={Send} disabled={busy} loading={send.isPending} onClick={askSend}>{t(`Envoyer à ${total}`, `Send to ${total}`)}</Button>
          </div>
        </div>
      ) : (
        c?.status === 'SENDING' && (
          <Button variant="danger" icon={XCircle} loading={cancel.isPending} onClick={() => cancel.mutate()}>{t('Annuler l’envoi', 'Cancel sending')}</Button>
        )
      )}
      {c?.status === 'SCHEDULED' && (
        <Button variant="outline" icon={XCircle} loading={cancel.isPending} onClick={() => cancel.mutate()}>{t('Annuler la programmation', 'Cancel schedule')}</Button>
      )}

      <MediaPicker open={pickImage} onClose={() => setPickImage(false)} onSelect={(items) => { const m = items[0]; if (m?.url) insert(`<img src="${m.jpegUrl ?? m.url}" alt="" style="max-width:100%;border-radius:12px" />\n`); setPickImage(false); }} folder="newsletter" />
    </div>
  );
}

// ─── Liste ──────────────────────────────────────────────────────────────────

export function CampaignsPanel() {
  const { t, dateTime } = useI18n();
  const toast = useToast();
  const confirm = useConfirm();
  const qc = useQueryClient();
  const statusLabel = useStatusLabel();
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['admin', 'campaigns', page], queryFn: () => api.get<Paged<Campaign>>('/admin/newsletter/campaigns', { page, pageSize: 12 }), placeholderData: (p) => p, refetchInterval: (q) => (q.state.data?.items.some((c) => c.status === 'SENDING') ? 5000 : false) });
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin', 'campaigns'] });
  const dup = useMutation({ mutationFn: (id: string) => api.post<Campaign>(`/admin/newsletter/campaigns/${id}/duplicate`), onSuccess: (c) => { refresh(); setEditing(c.id); }, onError: (e) => toast.error(errorMessage(e)) });
  const del = useMutation({ mutationFn: (id: string) => api.del(`/admin/newsletter/campaigns/${id}`), onSuccess: () => { refresh(); toast.success(t('Campagne supprimée', 'Campaign deleted')); }, onError: (e) => toast.error(errorMessage(e)) });
  const stats = useMemo(() => {
    const items = data?.items ?? [];
    return { sent: items.filter((c) => c.status === 'SENT').length, mails: items.reduce((n, c) => n + c.sentCount, 0) };
  }, [data]);

  return (
    <AnimatePresence mode="wait" initial={false}>
      {editing ? (
        <motion.div key={editing} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
          <Composer id={editing === 'new' ? null : editing} onBack={() => { setEditing(null); refresh(); }} />
        </motion.div>
      ) : (
        <motion.div key="list" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted">{t(`${stats.sent} campagne(s) envoyée(s) · ${stats.mails} e-mail(s) délivrés`, `${stats.sent} campaign(s) sent · ${stats.mails} email(s) delivered`)}</p>
            <Button icon={Plus} onClick={() => setEditing('new')}>{t('Nouvelle campagne', 'New campaign')}</Button>
          </div>
          {isError ? (
            <ErrorState onRetry={() => refetch()} />
          ) : isLoading ? (
            <SkeletonCards count={3} />
          ) : !data?.items.length ? (
            <div className="card">
              <EmptyState icon={Send} title={t('Aucune campagne pour le moment', 'No campaigns yet')} text={t('Annoncez une nouveauté, une promotion ou un créneau libéré à toute votre communauté.', 'Announce news, a promotion or a freed-up slot to your whole community.')} action={<Button icon={Plus} onClick={() => setEditing('new')}>{t('Créer ma première campagne', 'Create my first campaign')}</Button>} />
            </div>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {data.items.map((c, i) => (
                  <motion.article key={c.id} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }} className="card card-hover flex flex-col p-5">
                    <button type="button" className="text-left" onClick={() => setEditing(c.id)}>
                      <div className="mb-3 flex items-start justify-between gap-2">
                        <Badge tone={STATUS_TONE[c.status]} dot>{statusLabel(c.status)}</Badge>
                        <span className="text-xs text-muted">{dateTime(c.sentAt ?? c.scheduledAt ?? c.createdAt)}</span>
                      </div>
                      <h3 className="line-clamp-2 font-semibold leading-snug">{c.name}</h3>
                      <p className="mt-1 line-clamp-1 text-sm text-muted">{Object.values(c.subject ?? {}).find(Boolean) || t('(sans objet)', '(no subject)')}</p>
                    </button>
                    {(c.status === 'SENT' || c.status === 'SENDING') && (
                      <div className="mt-4">
                        <div className="mb-1 flex justify-between text-xs text-muted"><span>{t('Envoyés', 'Delivered')}</span><span>{c.sentCount}/{c.recipientsTotal}</span></div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-soft"><div className="h-full rounded-full bg-primary" style={{ width: `${c.recipientsTotal ? (c.sentCount / c.recipientsTotal) * 100 : 0}%` }} /></div>
                      </div>
                    )}
                    <div className="mt-auto flex justify-end gap-1 pt-4">
                      <Button size="icon" variant="ghost" icon={Copy} aria-label={t('Dupliquer', 'Duplicate')} onClick={() => dup.mutate(c.id)} />
                      {c.status !== 'SENDING' && <Button size="icon" variant="ghost" icon={Trash2} className="text-bad" aria-label={t('Supprimer', 'Delete')} onClick={async () => { if (await confirm({ title: t('Supprimer cette campagne ?', 'Delete this campaign?'), message: c.name, danger: true })) del.mutate(c.id); }} />}
                    </div>
                  </motion.article>
                ))}
              </div>
              {data.pageCount > 1 && <Pagination page={data.page} pageCount={data.pageCount} total={data.total} onPage={setPage} />}
            </>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
