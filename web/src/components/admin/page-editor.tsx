'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleAlert, Trash2 } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { slugify } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import type { Localized } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Badge, PageLoader } from '@/components/ui/feedback';
import { Field, Input, Select } from '@/components/ui/form';
import { PageHeader, Section } from '@/components/ui/layout-bits';
import { LocalizedInput } from '@/components/ui/localized-input';
import { useConfirm } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';
import { Block, BlockBuilder } from './block-editor';
import { LockedForm } from './bits';
import { useUnsavedGuard } from './unsaved-guard';

interface ApiPage {
  id: string;
  slug: string;
  type: string;
  title: Localized;
  blocks: Block[];
  seo: { title?: Localized; description?: Localized } | null;
  status: 'DRAFT' | 'PUBLISHED' | 'SCHEDULED' | 'ARCHIVED';
  publishedAt: string | null;
  protected: boolean;
}
interface Form { title: Localized; slug: string; status: ApiPage['status']; publishedAt: string; blocks: Block[]; seoTitle: Localized; seoDescription: Localized }
const blank = (): Form => ({ title: {}, slug: '', status: 'DRAFT', publishedAt: '', blocks: [], seoTitle: {}, seoDescription: {} });
const fromApi = (p: ApiPage): Form => ({ title: p.title ?? {}, slug: p.slug, status: p.status, publishedAt: p.publishedAt ? p.publishedAt.slice(0, 16) : '', blocks: (p.blocks ?? []) as Block[], seoTitle: p.seo?.title ?? {}, seoDescription: p.seo?.description ?? {} });

export function PageEditor({ id }: { id?: string }) {
  const { t, L } = useI18n();
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const isNew = !id;
  const { data: page, isLoading } = useQuery({ queryKey: ['admin', 'page', id], queryFn: () => api.get<ApiPage>(`/admin/content/pages/${id}`), enabled: !!id });
  const [form, setForm] = useState<Form>(blank);
  const [editing, setEditing] = useState(isNew);
  useEffect(() => { if (page) setForm(fromApi(page)); }, [page]);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  // Modifications en cours non enregistrées (ex. vidéo téléversée mais page pas encore enregistrée)
  const dirty = editing && JSON.stringify(form) !== JSON.stringify(page ? fromApi(page) : blank());
  useUnsavedGuard(dirty);

  // SEO : on n'envoie que les champs remplis (un titre vide {} ne doit pas remplacer le titre par défaut du site)
  const compactSeo = (seo: Record<string, Localized>) => Object.fromEntries(Object.entries(seo).filter(([, v]) => Object.keys(v).length));
  const clean = (l: Localized) => Object.fromEntries(Object.entries(l).filter(([, v]) => v?.trim()));
  const save = async () => {
    if (!Object.values(form.title).some((v) => v?.trim())) throw new Error(t('Le titre est obligatoire', 'The title is required'));
    const body = { title: clean(form.title), ...(form.slug.trim() && !page?.protected ? { slug: slugify(form.slug) } : {}), status: form.status, ...(form.status === 'SCHEDULED' && form.publishedAt ? { publishedAt: new Date(form.publishedAt).toISOString() } : {}), blocks: form.blocks, seo: compactSeo({ title: clean(form.seoTitle), description: clean(form.seoDescription) }) };
    if (isNew) {
      const created = await api.post<{ id: string }>('/admin/content/pages', body);
      toast.success(t('Page créée', 'Page created'));
      qc.invalidateQueries({ queryKey: ['admin', 'pages'] });
      router.replace(`/admin/contenu/pages/${created.id}`);
    } else {
      const updated = await api.patch<ApiPage>(`/admin/content/pages/${id}`, body);
      qc.setQueryData(['admin', 'page', id], updated);
      qc.invalidateQueries({ queryKey: ['admin', 'pages'] });
      setForm(fromApi(updated));
      setEditing(false);
      toast.success(t('Page enregistrée', 'Page saved'));
    }
  };
  const remove = useMutation({ mutationFn: () => api.del(`/admin/content/pages/${id}`), onSuccess: () => { toast.success(t('Page supprimée', 'Page deleted')); qc.invalidateQueries({ queryKey: ['admin', 'pages'] }); router.replace('/admin/contenu'); }, onError: (e) => toast.error(errorMessage(e)) });

  if (!isNew && (isLoading || !page)) return <PageLoader />;
  return (
    <>
      <PageHeader back={{ href: '/admin/contenu', label: t('Contenu du site', 'Site content') }} title={isNew ? t('Nouvelle page', 'New page') : L(page?.title)} eyebrow={page?.protected ? <Badge tone="info">{t('Page système', 'System page')}</Badge> : undefined}
        actions={!isNew && !page?.protected ? <Button variant="ghost" size="sm" icon={Trash2} className="text-bad" onClick={async () => { if (await confirm({ title: t('Supprimer cette page ?', 'Delete this page?'), danger: true })) remove.mutate(); }}>{t('Supprimer', 'Delete')}</Button> : undefined} />
      <LockedForm editing={editing} onEdit={() => setEditing(true)} onCancel={() => { if (page) setForm(fromApi(page)); setEditing(false); }} onSave={save}
        extra={dirty ? <span className="inline-flex items-center gap-1.5 px-2 text-xs font-medium text-warn"><CircleAlert className="h-4 w-4" />{t('Non enregistré', 'Unsaved')}</span> : undefined}>
        <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
          <div className="space-y-6">
            <Section title={t('Contenu', 'Content')} description={t('Empilez des blocs : ils s’affichent dans cet ordre sur le site et l’application.', 'Stack blocks: they appear in this order on the site.')}>
              <BlockBuilder blocks={form.blocks} onChange={(b) => set('blocks', b)} />
            </Section>
          </div>
          <div className="space-y-6 xl:sticky xl:top-20 xl:self-start">
            <Section title={t('Page', 'Page')}>
              <div className="space-y-4">
                <LocalizedInput label={t('Titre', 'Title')} required value={form.title} onChange={(v) => set('title', v)} />
                <Field label={t('Adresse', 'Address')} hint={page?.protected ? t('Les pages système gardent leur adresse.', 'System pages keep their address.') : undefined}><Input value={form.slug} disabled={!!page?.protected} onChange={(e) => set('slug', e.target.value)} placeholder="ma-page" /></Field>
                <Field label={t('Statut', 'Status')}>
                  <Select value={form.status} onChange={(e) => set('status', e.target.value as Form['status'])}>
                    <option value="DRAFT">{t('Brouillon', 'Draft')}</option><option value="PUBLISHED">{t('Publiée', 'Published')}</option><option value="SCHEDULED">{t('Programmée', 'Scheduled')}</option><option value="ARCHIVED">{t('Archivée', 'Archived')}</option>
                  </Select>
                </Field>
                {form.status === 'SCHEDULED' && <Field label={t('Publication le', 'Publish on')}><Input type="datetime-local" value={form.publishedAt} onChange={(e) => set('publishedAt', e.target.value)} /></Field>}
              </div>
            </Section>
            <Section title="SEO">
              <div className="space-y-4">
                <LocalizedInput label={t('Titre', 'Title')} value={form.seoTitle} onChange={(v) => set('seoTitle', v)} maxLength={70} />
                <LocalizedInput label={t('Description', 'Description')} multiline rows={3} value={form.seoDescription} onChange={(v) => set('seoDescription', v)} maxLength={170} />
              </div>
            </Section>
          </div>
        </div>
      </LockedForm>
    </>
  );
}
