'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDown, ArrowUp, ChevronRight, ImagePlus, Pencil, Plus, Tags, Trash2 } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { cx, slugify } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import type { Localized } from '@/lib/types';
import { Thumb } from '@/components/admin/bits';
import { Button } from '@/components/ui/button';
import { Badge, EmptyState, ErrorState, SkeletonCards } from '@/components/ui/feedback';
import { Field, Input, Select, Switch } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/layout-bits';
import { LocalizedInput } from '@/components/ui/localized-input';
import { MediaPicker } from '@/components/ui/media-picker';
import { Modal, useConfirm } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';

interface Cat {
  id: string;
  name: Localized;
  slug: string;
  parentId: string | null;
  description: Localized | null;
  imageUrl: string | null;
  isActive: boolean;
  productCount: number;
  children: Cat[];
}
interface Draft {
  id?: string;
  name: Localized;
  slug: string;
  parentId: string;
  description: Localized;
  imageUrl: string | null;
  isActive: boolean;
}
const blank = (parentId = ''): Draft => ({ name: {}, slug: '', parentId, description: {}, imageUrl: null, isActive: true });

export default function CategoriesPage() {
  const { t, L } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const { can } = useAuth();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [media, setMedia] = useState(false);
  const [openIds, setOpenIds] = useState<Set<string>>(new Set());
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['admin', 'categories'], queryFn: () => api.get<Cat[]>('/admin/categories') });
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin', 'categories'] });
  const err = (e: unknown) => toast.error(errorMessage(e));

  const save = useMutation({
    mutationFn: (d: Draft) => {
      const body = { name: d.name, ...(d.slug.trim() ? { slug: slugify(d.slug) } : {}), parentId: d.parentId || null, description: d.description, imageUrl: d.imageUrl, isActive: d.isActive };
      return d.id ? api.patch(`/admin/categories/${d.id}`, body) : api.post('/admin/categories', body);
    },
    onSuccess: () => { toast.success(t('Catégorie enregistrée', 'Category saved')); setDraft(null); refresh(); },
    onError: err,
  });
  const reorder = useMutation({ mutationFn: (ids: string[]) => api.put('/admin/categories/reorder', { ids }), onSuccess: refresh, onError: err });
  const remove = useMutation({ mutationFn: (id: string) => api.del(`/admin/categories/${id}`), onSuccess: () => { toast.success(t('Catégorie supprimée', 'Category deleted')); refresh(); }, onError: err });

  const roots = data ?? [];
  const move = (siblings: Cat[], i: number, dir: -1 | 1) => {
    const ids = siblings.map((s) => s.id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    reorder.mutate(ids);
  };
  const flat = (list: Cat[], depth = 0): { id: string; label: string }[] => list.flatMap((c) => [{ id: c.id, label: `${'— '.repeat(depth)}${L(c.name)}` }, ...flat(c.children, depth + 1)]);
  const toggle = (id: string) => setOpenIds((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const row = (c: Cat, siblings: Cat[], i: number, depth: number) => {
    const open = openIds.has(c.id) || depth === 0;
    return (
      <div key={c.id}>
        <motion.div layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={cx('card flex items-center gap-3 p-3', depth > 0 && 'ml-6 sm:ml-10')}>
          {c.children.length > 0 ? (
            <button type="button" onClick={() => toggle(c.id)} className="grid h-8 w-8 place-items-center rounded-full hover:bg-soft" aria-label="toggle"><ChevronRight className={cx('h-4 w-4 transition', open && 'rotate-90')} /></button>
          ) : <span className="w-8" />}
          <Thumb src={c.imageUrl} className="h-11 w-11" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{L(c.name)}</p>
            <p className="truncate text-xs text-muted">/{c.slug} · {c.productCount} {t('produit(s)', 'product(s)')}</p>
          </div>
          {!c.isActive && <Badge tone="neutral">{t('Masquée', 'Hidden')}</Badge>}
          {can('catalog') && (
            <div className="flex shrink-0 items-center">
              <Button size="icon" variant="ghost" icon={ArrowUp} aria-label="↑" disabled={i === 0} onClick={() => move(siblings, i, -1)} />
              <Button size="icon" variant="ghost" icon={ArrowDown} aria-label="↓" disabled={i === siblings.length - 1} onClick={() => move(siblings, i, 1)} />
              <Button size="icon" variant="ghost" icon={Plus} aria-label={t('Sous-catégorie', 'Subcategory')} className="hidden sm:inline-flex" onClick={() => setDraft(blank(c.id))} />
              <Button size="icon" variant="ghost" icon={Pencil} aria-label={t('Modifier', 'Edit')} onClick={() => setDraft({ id: c.id, name: c.name ?? {}, slug: c.slug, parentId: c.parentId ?? '', description: c.description ?? {}, imageUrl: c.imageUrl, isActive: c.isActive })} />
              <Button size="icon" variant="ghost" icon={Trash2} className="text-bad" aria-label={t('Supprimer', 'Delete')} onClick={async () => { if (await confirm({ title: t('Supprimer cette catégorie ?', 'Delete this category?'), message: t('Les produits restent dans le catalogue ; les sous-catégories remontent à la racine.', 'Products stay in the catalogue; subcategories move to the root.'), danger: true })) remove.mutate(c.id); }} />
            </div>
          )}
        </motion.div>
        <AnimatePresence initial={false}>
          {open && c.children.length > 0 && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="mt-2 space-y-2 overflow-hidden">
              {c.children.map((ch, idx) => row(ch, c.children, idx, depth + 1))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  };

  return (
    <>
      <PageHeader title={t('Catégories', 'Categories')} description={t('Organisez votre boutique : deux niveaux suffisent pour rester lisible.', 'Organise your shop: two levels keep things readable.')} actions={can('catalog') && <Button icon={Plus} onClick={() => setDraft(blank())}>{t('Nouvelle catégorie', 'New category')}</Button>} />
      {isError ? <ErrorState onRetry={() => refetch()} /> : isLoading ? <SkeletonCards count={4} className="!grid-cols-1" /> : !roots.length ? (
        <div className="card"><EmptyState icon={Tags} title={t('Aucune catégorie', 'No categories')} text={t('Ex. : Huiles, Masques, Shampoings, Accessoires.', 'E.g. Oils, Masks, Shampoos, Accessories.')} action={<Button icon={Plus} onClick={() => setDraft(blank())}>{t('Créer', 'Create')}</Button>} /></div>
      ) : <div className="space-y-2">{roots.map((c, i) => row(c, roots, i, 0))}</div>}

      <Modal open={!!draft} onClose={() => setDraft(null)} size="lg" title={draft?.id ? t('Modifier la catégorie', 'Edit category') : t('Nouvelle catégorie', 'New category')}
        footer={<><Button variant="outline" onClick={() => setDraft(null)}>{t('Annuler', 'Cancel')}</Button><Button loading={save.isPending} disabled={!draft || !Object.values(draft.name).some((v) => v?.trim())} onClick={() => draft && save.mutate(draft)}>{t('Enregistrer', 'Save')}</Button></>}>
        {draft && (
          <div className="space-y-4">
            <LocalizedInput label={t('Nom', 'Name')} required value={draft.name} onChange={(v) => setDraft({ ...draft, name: v })} />
            <LocalizedInput label={t('Description', 'Description')} multiline rows={2} value={draft.description} onChange={(v) => setDraft({ ...draft, description: v })} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('Catégorie parente', 'Parent category')}>
                <Select value={draft.parentId} onChange={(e) => setDraft({ ...draft, parentId: e.target.value })}>
                  <option value="">{t('Aucune (racine)', 'None (root)')}</option>
                  {flat(roots).filter((c) => c.id !== draft.id).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </Select>
              </Field>
              <Field label={t('Adresse', 'Slug')}><Input value={draft.slug} onChange={(e) => setDraft({ ...draft, slug: e.target.value })} placeholder="huiles" /></Field>
            </div>
            <div className="flex items-center gap-3">
              <Thumb src={draft.imageUrl} className="h-16 w-16" />
              <Button variant="outline" icon={ImagePlus} onClick={() => setMedia(true)}>{draft.imageUrl ? t("Changer l'image", 'Change image') : t('Ajouter une image', 'Add an image')}</Button>
              {draft.imageUrl && <Button variant="ghost" onClick={() => setDraft({ ...draft, imageUrl: null })}>{t('Retirer', 'Remove')}</Button>}
            </div>
            <Switch checked={draft.isActive} onChange={(v) => setDraft({ ...draft, isActive: v })} label={t('Visible dans la boutique', 'Visible in the shop')} />
          </div>
        )}
      </Modal>
      <MediaPicker open={media} onClose={() => setMedia(false)} onSelect={(m) => { if (m[0] && draft) setDraft({ ...draft, imageUrl: m[0].url }); }} />
    </>
  );
}
