'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDown, ArrowUp, ExternalLink, FileText, HelpCircle, Image as ImageIcon, Megaphone, Pencil, Plus, Save, Trash2 } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import type { Localized, MediaImage, Paged } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Badge, EmptyState, ErrorState, SkeletonCards } from '@/components/ui/feedback';
import { Field, Input, Select, Switch } from '@/components/ui/form';
import { Section } from '@/components/ui/layout-bits';
import { LocalizedInput } from '@/components/ui/localized-input';
import { MediaPicker } from '@/components/ui/media-picker';
import { Drawer, Modal, useConfirm } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';
import { FRAMES, frameClass, frameLabel } from './frames';
import { Thumb, moveItem, updateAt } from './bits';

const clean = (l: Localized | null | undefined): Localized => Object.fromEntries(Object.entries(l ?? {}).filter(([, v]) => v?.trim()));
const has = (l: Localized | null | undefined) => Object.values(l ?? {}).some((v) => v?.trim());

// ───────────────────────── Pages ─────────────────────────

interface PageRow { id: string; slug: string; type: string; title: Localized; status: 'DRAFT' | 'PUBLISHED' | 'SCHEDULED' | 'ARCHIVED'; updatedAt: string; protected: boolean; missingTranslations: string[] }

export function PagesPanel() {
  const { t, L, date } = useI18n();
  const { can } = useAuth();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['admin', 'pages'], queryFn: () => api.get<Paged<PageRow>>('/admin/content/pages', { pageSize: 100 }) });
  const tone = { DRAFT: 'neutral', PUBLISHED: 'success', SCHEDULED: 'info', ARCHIVED: 'warning' } as const;
  const label = { DRAFT: t('Brouillon', 'Draft'), PUBLISHED: t('Publiée', 'Published'), SCHEDULED: t('Programmée', 'Scheduled'), ARCHIVED: t('Archivée', 'Archived') };
  return (
    <div className="space-y-4">
      <div className="flex justify-end">{can('content') && <Link href="/admin/contenu/pages/nouvelle" className="btn btn-primary"><Plus className="h-4 w-4" />{t('Nouvelle page', 'New page')}</Link>}</div>
      {isError ? <ErrorState onRetry={() => refetch()} /> : isLoading ? <SkeletonCards count={4} /> : !data?.items.length ? (
        <div className="card"><EmptyState icon={FileText} title={t('Aucune page', 'No pages')} /></div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {data.items.map((p, i) => (
            <motion.div key={p.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 10) * 0.03 }} whileHover={{ y: -3 }}>
              <Link href={`/admin/contenu/pages/${p.id}`} className="card group flex h-full flex-col gap-3 p-5 transition-shadow hover:shadow-lg">
                <div className="flex items-start justify-between gap-2">
                  <span className="grid h-10 w-10 place-items-center rounded-2xl bg-primary/10 text-primary"><FileText className="h-5 w-5" /></span>
                  <Badge tone={tone[p.status]}>{label[p.status]}</Badge>
                </div>
                <div className="min-w-0">
                  <h3 className="truncate font-display text-lg group-hover:text-primary">{L(p.title)}</h3>
                  <p className="truncate text-sm text-muted">/{p.slug === 'home' ? '' : p.slug}</p>
                </div>
                <div className="mt-auto flex flex-wrap items-center gap-2 text-xs text-muted">
                  {p.protected && <Badge tone="info">{t('Système', 'System')}</Badge>}
                  {p.missingTranslations.length > 0 && <Badge tone="warning">{t('Traduction manquante', 'Missing translation')} · {p.missingTranslations.join(', ').toUpperCase()}</Badge>}
                  <span className="ml-auto">{date(p.updatedAt)}</span>
                </div>
              </Link>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
}

// ───────────────────────── Menus ─────────────────────────

interface MenuItem { label: Localized; href: string; external?: boolean; children?: MenuItem[] }
type MenuKey = 'header' | 'footer' | 'footer-legal';

function MenuEditor({ menuKey, title, description, initial }: { menuKey: MenuKey; title: string; description: string; initial: MenuItem[] }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const { can } = useAuth();
  const [items, setItems] = useState<MenuItem[]>(initial);
  const [editing, setEditing] = useState(false);
  useEffect(() => { if (!editing) setItems(initial); }, [initial, editing]);
  const save = useMutation({
    mutationFn: () => {
      if (items.some((i) => !has(i.label) || !i.href.trim())) throw new Error(t('Chaque lien a besoin d’un libellé et d’une adresse', 'Each link needs a label and an address'));
      return api.put(`/admin/content/menus/${menuKey}`, { items: items.map((i) => ({ label: clean(i.label), href: i.href.trim(), external: !!i.external })) });
    },
    onSuccess: () => { toast.success(t('Menu enregistré', 'Menu saved')); setEditing(false); qc.invalidateQueries({ queryKey: ['admin', 'menus'] }); qc.invalidateQueries({ queryKey: ['site-config'] }); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Section title={title} description={description} actions={can('content') && (editing ? (
      <div className="flex gap-2"><Button variant="ghost" size="sm" onClick={() => { setItems(initial); setEditing(false); }}>{t('Annuler', 'Cancel')}</Button><Button size="sm" icon={Save} loading={save.isPending} onClick={() => save.mutate()}>{t('Enregistrer', 'Save')}</Button></div>
    ) : <Button variant="outline" size="sm" icon={Pencil} onClick={() => setEditing(true)}>{t('Modifier', 'Edit')}</Button>)}>
      <fieldset disabled={!editing} className="min-w-0 space-y-3 border-0 p-0">
        <AnimatePresence initial={false}>
          {items.map((it, i) => (
            <motion.div key={i} layout initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }} className="rounded-2xl border border-line bg-soft/40 p-3">
              <div className="grid gap-3 md:grid-cols-[1fr_1fr_auto]">
                <LocalizedInput label={t('Libellé', 'Label')} value={it.label} onChange={(v) => setItems(updateAt(items, i, { label: v }))} />
                <Field label={t('Adresse', 'Address')}><Input value={it.href} onChange={(e) => setItems(updateAt(items, i, { href: e.target.value }))} placeholder="/boutique" /></Field>
                <div className="flex items-end gap-1 pb-1">
                  <Button variant="ghost" size="icon" aria-label="up" disabled={i === 0} onClick={() => setItems(moveItem(items, i, i - 1))}><ArrowUp className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="icon" aria-label="down" disabled={i === items.length - 1} onClick={() => setItems(moveItem(items, i, i + 1))}><ArrowDown className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="icon" aria-label="delete" className="text-bad" onClick={() => setItems(items.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </div>
              <div className="mt-2"><Switch checked={!!it.external} onChange={(v) => setItems(updateAt(items, i, { external: v }))} label={t('Lien externe (nouvel onglet)', 'External link (new tab)')} /></div>
            </motion.div>
          ))}
        </AnimatePresence>
        {!items.length && <p className="py-4 text-center text-sm text-muted">{t('Aucun lien pour le moment.', 'No links yet.')}</p>}
        {editing && <Button variant="outline" icon={Plus} onClick={() => setItems([...items, { label: {}, href: '', external: false }])}>{t('Ajouter un lien', 'Add a link')}</Button>}
      </fieldset>
    </Section>
  );
}

export function MenusPanel() {
  const { t } = useI18n();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['admin', 'menus'], queryFn: () => api.get<Record<string, MenuItem[]>>('/admin/content/menus') });
  if (isError) return <ErrorState onRetry={() => refetch()} />;
  if (isLoading) return <SkeletonCards count={2} className="!grid-cols-1" />;
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <MenuEditor menuKey="header" title={t('Menu principal', 'Main menu')} description={t('Liens affichés en haut du site.', 'Links shown at the top of the site.')} initial={data?.header ?? []} />
      <MenuEditor menuKey="footer" title={t('Pied de page', 'Footer')} description={t('Liens en bas de chaque page.', 'Links at the bottom of every page.')} initial={data?.footer ?? []} />
      <MenuEditor menuKey="footer-legal" title={t('Liens légaux', 'Legal links')} description={t('Mentions légales, CGV, confidentialité…', 'Legal notice, terms, privacy…')} initial={data?.['footer-legal'] ?? []} />
    </div>
  );
}

// ───────────────────────── FAQ ─────────────────────────

interface Faq { id: string; category: string; question: Localized; answer: Localized; position: number; isActive: boolean }

export function FaqPanel() {
  const { t, L } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const { can } = useAuth();
  const [draft, setDraft] = useState<Partial<Faq> | null>(null);
  const [editing, setEditing] = useState(false);
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['admin', 'faq'], queryFn: () => api.get<Faq[]>('/admin/content/faq') });
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin', 'faq'] });
  const err = (e: unknown) => toast.error(errorMessage(e));
  const save = useMutation({
    mutationFn: (d: Partial<Faq>) => {
      if (!has(d.question) || !has(d.answer)) throw new Error(t('Question et réponse sont obligatoires', 'Question and answer are required'));
      const body = { category: (d.category || 'general').trim(), question: clean(d.question), answer: clean(d.answer), isActive: d.isActive ?? true };
      return d.id ? api.patch(`/admin/content/faq/${d.id}`, body) : api.post('/admin/content/faq', body);
    },
    onSuccess: () => { toast.success(t('Question enregistrée', 'Question saved')); setDraft(null); setEditing(false); refresh(); },
    onError: err,
  });
  const toggle = useMutation({ mutationFn: (f: Faq) => api.patch(`/admin/content/faq/${f.id}`, { isActive: !f.isActive }), onSuccess: refresh, onError: err });
  const remove = useMutation({ mutationFn: (id: string) => api.del(`/admin/content/faq/${id}`), onSuccess: () => { toast.success(t('Question supprimée', 'Question deleted')); setDraft(null); refresh(); }, onError: err });
  const reorder = useMutation({ mutationFn: (ids: string[]) => api.put('/admin/content/faq/reorder', { ids }), onSuccess: refresh, onError: err });
  const list = data ?? [];
  const move = (i: number, dir: -1 | 1) => { const ids = list.map((f) => f.id); const j = i + dir; if (j < 0 || j >= ids.length) return; [ids[i], ids[j]] = [ids[j], ids[i]]; reorder.mutate(ids); };
  const categories = Array.from(new Set(list.map((f) => f.category)));

  return (
    <div className="space-y-4">
      <div className="flex justify-end">{can('content') && <Button icon={Plus} onClick={() => { setDraft({ category: categories[0] ?? 'general', question: {}, answer: {}, isActive: true }); setEditing(true); }}>{t('Nouvelle question', 'New question')}</Button>}</div>
      {isError ? <ErrorState onRetry={() => refetch()} /> : isLoading ? <SkeletonCards count={3} className="!grid-cols-1" /> : !list.length ? (
        <div className="card"><EmptyState icon={HelpCircle} title={t('Aucune question', 'No questions')} text={t('La FAQ rassure vos clientes et réduit les messages.', 'A FAQ reassures customers and cuts down on messages.')} /></div>
      ) : (
        <div className="space-y-3">
          {list.map((f, i) => (
            <motion.div key={f.id} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className={cx('card flex flex-col gap-3 p-4 sm:flex-row sm:items-center', !f.isActive && 'opacity-60')}>
              <div className="min-w-0 flex-1">
                <div className="mb-1 flex flex-wrap items-center gap-2"><Badge tone="primary">{f.category}</Badge>{!f.isActive && <Badge>{t('Masquée', 'Hidden')}</Badge>}</div>
                <p className="font-medium">{L(f.question)}</p>
                <p className="line-clamp-2 text-sm text-muted">{L(f.answer)}</p>
              </div>
              {can('content') && (
                <div className="flex shrink-0 items-center gap-1">
                  <Button variant="ghost" size="icon" aria-label="up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="icon" aria-label="down" disabled={i === list.length - 1} onClick={() => move(i, 1)}><ArrowDown className="h-4 w-4" /></Button>
                  <Switch checked={f.isActive} onChange={() => toggle.mutate(f)} />
                  <Button variant="outline" size="sm" icon={Pencil} onClick={() => { setDraft(f); setEditing(false); }}>{t('Ouvrir', 'Open')}</Button>
                </div>
              )}
            </motion.div>
          ))}
        </div>
      )}
      <Drawer open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? t('Question', 'Question') : t('Nouvelle question', 'New question')}
        footer={draft && (
          <div className="flex flex-wrap justify-between gap-2">
            {draft.id ? <Button variant="ghost" icon={Trash2} className="text-bad" onClick={async () => { if (await confirm({ title: t('Supprimer cette question ?', 'Delete this question?'), danger: true })) remove.mutate(draft.id!); }}>{t('Supprimer', 'Delete')}</Button> : <span />}
            <div className="flex gap-2">
              {editing ? (<><Button variant="ghost" onClick={() => (draft.id ? setEditing(false) : setDraft(null))}>{t('Annuler', 'Cancel')}</Button><Button icon={Save} loading={save.isPending} onClick={() => save.mutate(draft)}>{t('Enregistrer', 'Save')}</Button></>) : <Button icon={Pencil} onClick={() => setEditing(true)}>{t('Modifier', 'Edit')}</Button>}
            </div>
          </div>
        )}>
        {draft && (
          <fieldset disabled={!editing} className="min-w-0 space-y-4 border-0 p-0">
            <Field label={t('Catégorie', 'Category')} hint={t('Regroupe les questions (ex. livraison, rendez-vous).', 'Groups questions (e.g. delivery, appointments).')}>
              <Input list="faq-cats" value={draft.category ?? ''} onChange={(e) => setDraft({ ...draft, category: e.target.value })} />
              <datalist id="faq-cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
            </Field>
            <LocalizedInput label={t('Question', 'Question')} required value={draft.question} onChange={(v) => setDraft({ ...draft, question: v })} />
            <LocalizedInput label={t('Réponse', 'Answer')} required multiline rows={6} value={draft.answer} onChange={(v) => setDraft({ ...draft, answer: v })} />
            <Switch checked={draft.isActive ?? true} onChange={(v) => setDraft({ ...draft, isActive: v })} label={t('Visible sur le site', 'Visible on the site')} />
          </fieldset>
        )}
      </Drawer>
    </div>
  );
}

// ───────────────────────── Bandeaux ─────────────────────────

interface Banner { id: string; text: Localized; link: string | null; isActive: boolean; startsAt: string | null; endsAt: string | null; position: number }
const toInput = (iso: string | null) => (iso ? iso.slice(0, 16) : '');

export function BannersPanel() {
  const { t, L, date } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const { can } = useAuth();
  const [draft, setDraft] = useState<Partial<Banner> | null>(null);
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['admin', 'banners'], queryFn: () => api.get<Banner[]>('/admin/content/banners') });
  const refresh = () => { qc.invalidateQueries({ queryKey: ['admin', 'banners'] }); qc.invalidateQueries({ queryKey: ['site-config'] }); };
  const err = (e: unknown) => toast.error(errorMessage(e));
  const save = useMutation({
    mutationFn: (d: Partial<Banner>) => {
      if (!has(d.text)) throw new Error(t('Le texte est obligatoire', 'Text is required'));
      const body = { text: clean(d.text), link: d.link?.trim() || undefined, isActive: d.isActive ?? true, startsAt: d.startsAt ? new Date(d.startsAt).toISOString() : undefined, endsAt: d.endsAt ? new Date(d.endsAt).toISOString() : undefined };
      return d.id ? api.patch(`/admin/content/banners/${d.id}`, { ...body, link: d.link?.trim() ?? '', startsAt: body.startsAt ?? null, endsAt: body.endsAt ?? null }) : api.post('/admin/content/banners', body);
    },
    onSuccess: () => { toast.success(t('Bandeau enregistré', 'Banner saved')); setDraft(null); refresh(); },
    onError: err,
  });
  const toggle = useMutation({ mutationFn: (b: Banner) => api.patch(`/admin/content/banners/${b.id}`, { isActive: !b.isActive }), onSuccess: refresh, onError: err });
  const remove = useMutation({ mutationFn: (id: string) => api.del(`/admin/content/banners/${id}`), onSuccess: () => { toast.success(t('Bandeau supprimé', 'Banner deleted')); refresh(); }, onError: err });
  const now = Date.now();
  const live = (b: Banner) => b.isActive && (!b.startsAt || new Date(b.startsAt).getTime() <= now) && (!b.endsAt || new Date(b.endsAt).getTime() >= now);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">{t('Messages défilants en haut du site : livraison offerte, soldes, congés…', 'Messages at the top of the site: free shipping, sales, holidays…')}</p>
        {can('content') && <Button icon={Plus} onClick={() => setDraft({ text: {}, isActive: true })}>{t('Nouveau bandeau', 'New banner')}</Button>}
      </div>
      {isError ? <ErrorState onRetry={() => refetch()} /> : isLoading ? <SkeletonCards count={2} className="!grid-cols-1" /> : !data?.length ? (
        <div className="card"><EmptyState icon={Megaphone} title={t('Aucun bandeau', 'No banners')} /></div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {data.map((b) => (
            <motion.div key={b.id} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="card overflow-hidden">
              <div className="bg-primary px-4 py-3 text-center text-sm font-medium text-white">{L(b.text)}</div>
              <div className="flex flex-wrap items-center gap-2 p-4">
                <Badge tone={live(b) ? 'success' : 'neutral'}>{live(b) ? t('En ligne', 'Live') : b.isActive ? t('Programmé / expiré', 'Scheduled / expired') : t('Désactivé', 'Off')}</Badge>
                {(b.startsAt || b.endsAt) && <span className="text-xs text-muted">{b.startsAt ? date(b.startsAt) : '…'} → {b.endsAt ? date(b.endsAt) : '…'}</span>}
                {can('content') && (
                  <div className="ml-auto flex items-center gap-1">
                    <Switch checked={b.isActive} onChange={() => toggle.mutate(b)} />
                    <Button variant="ghost" size="icon" aria-label="edit" onClick={() => setDraft(b)}><Pencil className="h-4 w-4" /></Button>
                    <Button variant="ghost" size="icon" aria-label="delete" className="text-bad" onClick={async () => { if (await confirm({ title: t('Supprimer ce bandeau ?', 'Delete this banner?'), danger: true })) remove.mutate(b.id); }}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                )}
              </div>
            </motion.div>
          ))}
        </div>
      )}
      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? t('Modifier le bandeau', 'Edit banner') : t('Nouveau bandeau', 'New banner')}
        footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setDraft(null)}>{t('Annuler', 'Cancel')}</Button><Button icon={Save} loading={save.isPending} onClick={() => draft && save.mutate(draft)}>{t('Enregistrer', 'Save')}</Button></div>}>
        {draft && (
          <div className="space-y-4">
            <LocalizedInput label={t('Texte', 'Text')} required value={draft.text} onChange={(v) => setDraft({ ...draft, text: v })} maxLength={140} />
            <Field label={t('Lien (facultatif)', 'Link (optional)')}><Input value={draft.link ?? ''} onChange={(e) => setDraft({ ...draft, link: e.target.value })} placeholder="/boutique" /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('Début', 'Start')}><Input type="datetime-local" value={toInput(draft.startsAt ?? null)} onChange={(e) => setDraft({ ...draft, startsAt: e.target.value || null })} /></Field>
              <Field label={t('Fin', 'End')}><Input type="datetime-local" value={toInput(draft.endsAt ?? null)} onChange={(e) => setDraft({ ...draft, endsAt: e.target.value || null })} /></Field>
            </div>
            <Switch checked={draft.isActive ?? true} onChange={(v) => setDraft({ ...draft, isActive: v })} label={t('Activé', 'Enabled')} />
          </div>
        )}
      </Modal>
    </div>
  );
}

// ───────────────────────── Galerie ─────────────────────────

interface GalleryItem { id: string; caption: Localized | null; frame: string; isActive: boolean; position: number; serviceId: string | null; service: { id: string; name: Localized } | null; media: MediaImage }
interface Svc { id: string; name: Localized }

export function GalleryPanel() {
  const { t, L } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const { can } = useAuth();
  const [picker, setPicker] = useState(false);
  const [draft, setDraft] = useState<GalleryItem | null>(null);
  const [editing, setEditing] = useState(false);
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['admin', 'gallery'], queryFn: () => api.get<GalleryItem[]>('/admin/content/gallery') });
  const { data: services } = useQuery({ queryKey: ['admin', 'services'], queryFn: () => api.get<Svc[]>('/admin/services') });
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin', 'gallery'] });
  const err = (e: unknown) => toast.error(errorMessage(e));
  const add = useMutation({
    mutationFn: async (media: MediaImage[]) => { for (const m of media) await api.post('/admin/content/gallery', { mediaId: m.id }); },
    onSuccess: () => { toast.success(t('Photos ajoutées', 'Photos added')); refresh(); },
    onError: err,
  });
  const save = useMutation({
    mutationFn: (d: GalleryItem) => api.patch(`/admin/content/gallery/${d.id}`, { caption: clean(d.caption), frame: d.frame, isActive: d.isActive, ...(d.serviceId ? { serviceId: d.serviceId } : {}) }),
    onSuccess: () => { toast.success(t('Photo mise à jour', 'Photo updated')); setDraft(null); setEditing(false); refresh(); },
    onError: err,
  });
  const remove = useMutation({ mutationFn: (id: string) => api.del(`/admin/content/gallery/${id}`), onSuccess: () => { toast.success(t('Photo retirée de la galerie', 'Photo removed from gallery')); setDraft(null); refresh(); }, onError: err });
  const reorder = useMutation({ mutationFn: (ids: string[]) => api.put('/admin/content/gallery/reorder', { ids }), onSuccess: refresh, onError: err });
  const list = data ?? [];
  const move = (i: number, dir: -1 | 1) => { const ids = list.map((g) => g.id); const j = i + dir; if (j < 0 || j >= ids.length) return; [ids[i], ids[j]] = [ids[j], ids[i]]; reorder.mutate(ids); };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">{t('Vos réalisations affichées sur le site, chacune avec son cadre.', 'Your work shown on the site, each with its own frame.')}</p>
        {can('content') && <Button icon={Plus} onClick={() => setPicker(true)}>{t('Ajouter des photos', 'Add photos')}</Button>}
      </div>
      {isError ? <ErrorState onRetry={() => refetch()} /> : isLoading ? <SkeletonCards count={6} /> : !list.length ? (
        <div className="card"><EmptyState icon={ImageIcon} title={t('Galerie vide', 'Empty gallery')} text={t('Ajoutez vos plus belles coiffures depuis la médiathèque.', 'Add your best styles from the media library.')} /></div>
      ) : (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
          {list.map((g, i) => (
            <motion.div key={g.id} layout initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: Math.min(i, 12) * 0.03 }} className={cx('card group overflow-hidden', !g.isActive && 'opacity-60')}>
              <button type="button" onClick={() => { setDraft(g); setEditing(false); }} className="block w-full p-4 text-left">
                <div className="mx-auto aspect-[4/5] w-full max-w-[200px] overflow-hidden bg-soft"><div className={cx('h-full w-full overflow-hidden', frameClass(g.frame))}>{/* eslint-disable-next-line @next/next/no-img-element */}{g.media.thumbUrl ? <img src={g.media.thumbUrl} alt="" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" style={{ objectPosition: `${g.media.focal.x * 100}% ${g.media.focal.y * 100}%` }} /> : null}</div></div>
                <p className="mt-3 truncate text-sm font-medium">{L(g.caption) || L(g.service?.name) || '—'}</p>
                <p className="truncate text-xs text-muted">{frameLabel(g.frame, t)}</p>
              </button>
              {can('content') && (
                <div className="flex justify-center gap-1 border-t border-line p-1.5">
                  <Button variant="ghost" size="icon" aria-label="left" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="h-4 w-4 -rotate-90" /></Button>
                  <Button variant="ghost" size="icon" aria-label="right" disabled={i === list.length - 1} onClick={() => move(i, 1)}><ArrowDown className="h-4 w-4 -rotate-90" /></Button>
                </div>
              )}
            </motion.div>
          ))}
        </div>
      )}
      <MediaPicker open={picker} multiple folder="gallery" onClose={() => setPicker(false)} onSelect={(m) => { setPicker(false); if (m.length) add.mutate(m); }} />
      <Drawer open={!!draft} onClose={() => setDraft(null)} title={t('Photo de la galerie', 'Gallery photo')}
        footer={draft && (
          <div className="flex flex-wrap justify-between gap-2">
            <Button variant="ghost" icon={Trash2} className="text-bad" onClick={async () => { if (await confirm({ title: t('Retirer cette photo de la galerie ?', 'Remove this photo from the gallery?'), message: t('Elle reste dans la médiathèque.', 'It stays in the media library.'), danger: true })) remove.mutate(draft.id); }}>{t('Retirer', 'Remove')}</Button>
            {editing ? (<div className="flex gap-2"><Button variant="ghost" onClick={() => { setEditing(false); setDraft(list.find((g) => g.id === draft.id) ?? null); }}>{t('Annuler', 'Cancel')}</Button><Button icon={Save} loading={save.isPending} onClick={() => save.mutate(draft)}>{t('Enregistrer', 'Save')}</Button></div>) : <Button icon={Pencil} onClick={() => setEditing(true)}>{t('Modifier', 'Edit')}</Button>}
          </div>
        )}>
        {draft && (
          <fieldset disabled={!editing} className="min-w-0 space-y-4 border-0 p-0">
            <div className="mx-auto aspect-[4/5] w-48 overflow-hidden"><div className={cx('h-full w-full overflow-hidden bg-soft', frameClass(draft.frame))}>{/* eslint-disable-next-line @next/next/no-img-element */}{draft.media.thumbUrl && <img src={draft.media.thumbUrl} alt="" className="h-full w-full object-cover" />}</div></div>
            <LocalizedInput label={t('Légende', 'Caption')} value={draft.caption} onChange={(v) => setDraft({ ...draft, caption: v })} />
            <Field label={t('Cadre', 'Frame')}>
              <div className="grid grid-cols-3 gap-2">
                {FRAMES.map((f) => (
                  <button key={f} type="button" onClick={() => setDraft({ ...draft, frame: f })} className={cx('rounded-2xl border p-2 text-center text-xs transition-colors', draft.frame === f ? 'border-primary bg-primary/10 text-primary' : 'border-line hover:bg-soft')}>
                    <span className={cx('mx-auto mb-1 block h-10 w-8 bg-primary/30', frameClass(f))} />{frameLabel(f, t)}
                  </button>
                ))}
              </div>
            </Field>
            <Field label={t('Prestation liée', 'Linked service')} hint={t('Permet d’afficher « Réserver ce style » sous la photo.', 'Lets the site show “Book this style” under the photo.')}>
              <Select value={draft.serviceId ?? ''} onChange={(e) => setDraft({ ...draft, serviceId: e.target.value || null })}>
                <option value="">{t('Aucune', 'None')}</option>
                {(services ?? []).map((s) => <option key={s.id} value={s.id}>{L(s.name)}</option>)}
              </Select>
            </Field>
            <Switch checked={draft.isActive} onChange={(v) => setDraft({ ...draft, isActive: v })} label={t('Visible sur le site', 'Visible on the site')} />
            <Link href="/admin/mediatheque" className="inline-flex items-center gap-1 text-sm text-primary hover:underline"><ExternalLink className="h-3.5 w-3.5" />{t('Retoucher la photo dans le studio', 'Edit the photo in the studio')}</Link>
          </fieldset>
        )}
      </Drawer>
    </div>
  );
}
