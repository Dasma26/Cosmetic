'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, ImagePlus, Link2, PackagePlus, Plus, Star, Trash2, X } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { cx, fromCents, slugify } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { useSite } from '@/lib/theme';
import type { Localized, MediaImage } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Badge, PageLoader } from '@/components/ui/feedback';
import { Checkbox, Field, Input, MoneyInput, Select, SegmentedControl, Switch, Textarea } from '@/components/ui/form';
import { PageHeader, Section } from '@/components/ui/layout-bits';
import { LocalizedInput } from '@/components/ui/localized-input';
import { MediaPicker } from '@/components/ui/media-picker';
import { Modal, useConfirm } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';
import { LockedForm, TagInput, Thumb, moveItem, updateAt } from './bits';
import { FRAMES, frameClass, frameLabel } from './frames';
import { ProductPicker, type PickedProduct } from './product-picker';

interface VariantForm {
  id?: string;
  key: string;
  sku: string;
  name: Localized;
  volume: string;
  priceCents: number;
  compareAtCents: number | null;
  costCents: number | null;
  /** Prix vendeur (revendeurs) : fixe, indépendant de la quantité ; null = pas de prix vendeur */
  resellerPriceCents: number | null;
  stock: number;
  lowStockThreshold: number;
  weightGrams: number;
  barcode: string;
  batchNumber: string;
  isDefault: boolean;
  isActive: boolean;
}
interface ImageForm {
  mediaId: string;
  frame: string;
  url: string | null;
}
interface KitForm {
  variantId: string;
  quantity: number;
  label: string;
}
interface Form {
  name: Localized;
  slug: string;
  type: 'SIMPLE' | 'KIT';
  status: 'DRAFT' | 'PUBLISHED' | 'SCHEDULED' | 'ARCHIVED';
  publishAt: string;
  subtitle: Localized;
  shortDescription: Localized;
  description: Localized;
  benefits: Localized;
  usage: Localized;
  precautions: Localized;
  inci: string;
  hairTypes: string[];
  benefitTags: string[];
  labels: string[];
  badges: string[];
  isFeatured: boolean;
  seoTitle: Localized;
  seoDescription: Localized;
  categoryIds: string[];
  variants: VariantForm[];
  images: ImageForm[];
  related: PickedProduct[];
  kitItems: KitForm[];
}
interface Category {
  id: string;
  name: Localized;
  children: Category[];
}
// Réponse GET /admin/products/:id (forme partielle utile à l'éditeur)
interface ApiProduct {
  id: string;
  name: Localized;
  slug: string;
  type: 'SIMPLE' | 'KIT';
  status: Form['status'];
  publishAt: string | null;
  subtitle: Localized | null;
  shortDescription: Localized | null;
  description: Localized | null;
  benefits: Localized | null;
  usage: Localized | null;
  precautions: Localized | null;
  inci: string | null;
  hairTypes: string[];
  benefitTags: string[];
  labels: string[];
  badges: string[];
  isFeatured: boolean;
  seo: { title?: Localized; description?: Localized } | null;
  categoryIds: string[];
  variants: (Omit<VariantForm, 'key' | 'name' | 'volume' | 'barcode' | 'batchNumber'> & { name: Localized | null; volume: string | null; barcode: string | null; batchNumber: string | null })[];
  images: (MediaImage & { mediaId: string })[];
  related: { related: { id: string; name: Localized; slug: string } }[];
  kitItems: { variantId: string; quantity: number; variant: { name: Localized | null; sku: string; product: { name: Localized } } }[];
}

let keySeed = 0;
const newKey = () => `v${Date.now()}-${keySeed++}`;
const blankVariant = (isDefault: boolean): VariantForm => ({ key: newKey(), sku: '', name: {}, volume: '', priceCents: 0, compareAtCents: null, costCents: null, resellerPriceCents: null, stock: 0, lowStockThreshold: 5, weightGrams: 0, barcode: '', batchNumber: '', isDefault, isActive: true });
const blank = (): Form => ({ name: {}, slug: '', type: 'SIMPLE', status: 'DRAFT', publishAt: '', subtitle: {}, shortDescription: {}, description: {}, benefits: {}, usage: {}, precautions: {}, inci: '', hairTypes: [], benefitTags: [], labels: [], badges: [], isFeatured: false, seoTitle: {}, seoDescription: {}, categoryIds: [], variants: [blankVariant(true)], images: [], related: [], kitItems: [] });

function fromApi(p: ApiProduct): Form {
  return {
    name: p.name ?? {},
    slug: p.slug,
    type: p.type,
    status: p.status,
    publishAt: p.publishAt ? p.publishAt.slice(0, 16) : '',
    subtitle: p.subtitle ?? {},
    shortDescription: p.shortDescription ?? {},
    description: p.description ?? {},
    benefits: p.benefits ?? {},
    usage: p.usage ?? {},
    precautions: p.precautions ?? {},
    inci: p.inci ?? '',
    hairTypes: p.hairTypes ?? [],
    benefitTags: p.benefitTags ?? [],
    labels: p.labels ?? [],
    badges: p.badges ?? [],
    isFeatured: p.isFeatured,
    seoTitle: p.seo?.title ?? {},
    seoDescription: p.seo?.description ?? {},
    categoryIds: p.categoryIds ?? [],
    variants: p.variants.map((v) => ({ ...v, key: v.id ?? newKey(), name: v.name ?? {}, volume: v.volume ?? '', barcode: v.barcode ?? '', batchNumber: v.batchNumber ?? '', compareAtCents: v.compareAtCents ?? null, costCents: v.costCents ?? null, resellerPriceCents: v.resellerPriceCents ?? null })),
    images: p.images.map((i) => ({ mediaId: i.mediaId, frame: i.frame, url: i.thumbUrl ?? i.url })),
    related: p.related.map((r) => ({ id: r.related.id, name: r.related.name, slug: r.related.slug, image: null })),
    kitItems: p.kitItems.map((k) => ({ variantId: k.variantId, quantity: k.quantity, label: `${k.variant.product.name?.fr ?? ''} · ${k.variant.name?.fr ?? k.variant.sku}` })),
  };
}

function toPayload(f: Form) {
  const clean = (l: Localized) => Object.fromEntries(Object.entries(l).filter(([, v]) => v?.trim()));
  return {
    name: clean(f.name),
    ...(f.slug.trim() ? { slug: slugify(f.slug) } : {}),
    type: f.type,
    status: f.status,
    publishAt: f.status === 'SCHEDULED' && f.publishAt ? new Date(f.publishAt).toISOString() : null,
    subtitle: clean(f.subtitle),
    shortDescription: clean(f.shortDescription),
    description: clean(f.description),
    benefits: clean(f.benefits),
    usage: clean(f.usage),
    precautions: clean(f.precautions),
    inci: f.inci,
    hairTypes: f.hairTypes,
    benefitTags: f.benefitTags,
    labels: f.labels,
    badges: f.badges,
    isFeatured: f.isFeatured,
    seo: { title: clean(f.seoTitle), description: clean(f.seoDescription) },
    categoryIds: f.categoryIds,
    variants: f.variants.map((v) => ({
      ...(v.id ? { id: v.id } : {}),
      sku: v.sku.trim(),
      name: clean(v.name),
      volume: v.volume,
      priceCents: v.priceCents,
      compareAtCents: v.compareAtCents,
      costCents: v.costCents,
      resellerPriceCents: v.resellerPriceCents,
      ...(v.id ? {} : { stock: v.stock }),
      lowStockThreshold: v.lowStockThreshold,
      weightGrams: v.weightGrams,
      barcode: v.barcode || undefined,
      batchNumber: v.batchNumber || undefined,
      isDefault: v.isDefault,
      isActive: v.isActive,
    })),
    images: f.images.map((i) => ({ mediaId: i.mediaId, frame: i.frame })),
    relatedIds: f.related.map((r) => r.id),
    kitItems: f.type === 'KIT' ? f.kitItems.map((k) => ({ variantId: k.variantId, quantity: k.quantity })) : [],
  };
}

export function ProductEditor({ id }: { id?: string }) {
  const { t, L } = useI18n();
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const { can } = useAuth();
  const site = useSite();
  const isNew = !id;

  const { data: product, isLoading } = useQuery({ queryKey: ['admin', 'product', id], queryFn: () => api.get<ApiProduct>(`/admin/products/${id}`), enabled: !!id });
  const { data: cats } = useQuery({ queryKey: ['admin', 'categories'], queryFn: () => api.get<Category[]>('/admin/categories') });

  const [form, setForm] = useState<Form>(blank);
  const [editing, setEditing] = useState(isNew);
  const [mediaOpen, setMediaOpen] = useState(false);
  const [relatedOpen, setRelatedOpen] = useState(false);
  const [kitOpen, setKitOpen] = useState(false);
  const [stockFor, setStockFor] = useState<VariantForm | null>(null);

  useEffect(() => {
    if (product) setForm(fromApi(product));
  }, [product]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const flatCats = useMemo(() => {
    const out: { id: string; label: string }[] = [];
    const walk = (list: Category[], depth: number) => list.forEach((c) => { out.push({ id: c.id, label: `${'— '.repeat(depth)}${L(c.name)}` }); walk(c.children ?? [], depth + 1); });
    walk(cats ?? [], 0);
    return out;
  }, [cats, L]);

  const save = async () => {
    if (!Object.values(form.name).some((v) => v?.trim())) throw new Error(t('Le nom du produit est obligatoire', 'The product name is required'));
    if (!form.variants.length || form.variants.some((v) => !v.sku.trim())) throw new Error(t('Chaque contenance doit avoir une référence (SKU)', 'Every size needs a SKU'));
    if (!form.variants.some((v) => v.isDefault && v.isActive)) throw new Error(t('Choisissez une contenance par défaut active', 'Pick an active default size'));
    const bad = form.variants.find((v) => v.resellerPriceCents != null && v.resellerPriceCents >= v.priceCents);
    if (bad) throw new Error(t(`Prix vendeur de « ${bad.volume || bad.sku} » : il doit être inférieur au prix client`, `Trade price of “${bad.volume || bad.sku}”: it must be lower than the customer price`));
    const payload = toPayload(form);
    if (isNew) {
      const created = await api.post<{ id: string }>('/admin/products', payload);
      toast.success(t('Produit créé', 'Product created'));
      qc.invalidateQueries({ queryKey: ['admin', 'products'] });
      router.replace(`/admin/produits/${created.id}`);
    } else {
      const updated = await api.patch<ApiProduct>(`/admin/products/${id}`, payload);
      qc.setQueryData(['admin', 'product', id], updated);
      qc.invalidateQueries({ queryKey: ['admin', 'products'] });
      setForm(fromApi(updated));
      setEditing(false);
      toast.success(t('Produit enregistré', 'Product saved'));
    }
  };

  const remove = useMutation({
    mutationFn: () => api.del(`/admin/products/${id}`),
    onSuccess: () => { toast.success(t('Produit supprimé', 'Product deleted')); qc.invalidateQueries({ queryKey: ['admin', 'products'] }); router.replace('/admin/produits'); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (!isNew && (isLoading || !product)) return <PageLoader />;

  const frames = (site?.theme.frames?.length ? site.theme.frames : FRAMES) as string[];
  const setVariant = (i: number, patch: Partial<VariantForm>) => set('variants', updateAt(form.variants, i, patch));
  const makeDefault = (i: number) => set('variants', form.variants.map((v, idx) => ({ ...v, isDefault: idx === i })));

  return (
    <>
      <PageHeader
        back={{ href: '/admin/produits', label: t('Produits', 'Products') }}
        title={isNew ? t('Nouveau produit', 'New product') : product ? L(product.name) : ''}
        actions={!isNew && can('catalog') ? <Button variant="ghost" size="sm" icon={Trash2} className="text-bad" onClick={async () => { if (await confirm({ title: t('Supprimer ce produit ?', 'Delete this product?'), danger: true })) remove.mutate(); }}>{t('Supprimer', 'Delete')}</Button> : undefined}
      />
      <LockedForm editing={editing} onEdit={() => setEditing(true)} onCancel={() => { if (product) setForm(fromApi(product)); setEditing(false); }} onSave={save} canEdit={can('catalog')}>
        <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
          <div className="space-y-6">
            <Section title={t('Présentation', 'Presentation')}>
              <div className="space-y-4">
                <LocalizedInput label={t('Nom du produit', 'Product name')} required value={form.name} onChange={(v) => set('name', v)} />
                <LocalizedInput label={t('Accroche', 'Tagline')} value={form.subtitle} onChange={(v) => set('subtitle', v)} />
                <LocalizedInput label={t('Description courte', 'Short description')} multiline rows={2} value={form.shortDescription} onChange={(v) => set('shortDescription', v)} />
                <LocalizedInput label={t('Description complète', 'Full description')} multiline rows={6} value={form.description} onChange={(v) => set('description', v)} />
              </div>
            </Section>

            <Section title={t('Soin capillaire', 'Hair care')} description={t('Ces informations alimentent les filtres de la boutique.', 'These details power the shop filters.')}>
              <div className="space-y-4">
                <LocalizedInput label={t('Bienfaits', 'Benefits')} multiline rows={3} value={form.benefits} onChange={(v) => set('benefits', v)} />
                <LocalizedInput label={t("Conseils d'utilisation", 'How to use')} multiline rows={3} value={form.usage} onChange={(v) => set('usage', v)} />
                <LocalizedInput label={t('Précautions', 'Precautions')} multiline rows={2} value={form.precautions} onChange={(v) => set('precautions', v)} />
                <Field label={t('Ingrédients (INCI)', 'Ingredients (INCI)')}><Textarea rows={3} value={form.inci} onChange={(e) => set('inci', e.target.value)} /></Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={t('Types de cheveux', 'Hair types')}><TagInput value={form.hairTypes} onChange={(v) => set('hairTypes', v)} suggestions={['crépus', 'bouclés', 'frisés', 'lisses', 'secs', 'abîmés'].slice(0, 6)} placeholder={t('Ajouter…', 'Add…')} /></Field>
                  <Field label={t('Bienfaits (filtres)', 'Benefit tags')}><TagInput value={form.benefitTags} onChange={(v) => set('benefitTags', v)} suggestions={['hydratation', 'pousse', 'brillance', 'réparation']} placeholder={t('Ajouter…', 'Add…')} /></Field>
                  <Field label={t('Labels', 'Labels')}><TagInput value={form.labels} onChange={(v) => set('labels', v)} suggestions={['fabrication-artisanale', 'vegan', 'bio']} placeholder={t('Ajouter…', 'Add…')} /></Field>
                  <Field label={t('Pastilles', 'Badges')}><TagInput value={form.badges} onChange={(v) => set('badges', v)} suggestions={['nouveau', 'best-seller', 'édition limitée']} placeholder={t('Ajouter…', 'Add…')} /></Field>
                </div>
              </div>
            </Section>

            <Section title={t('Contenances et prix', 'Sizes and prices')} description={t('Chaque contenance a son prix client, son prix vendeur (facultatif), son stock et sa référence.', 'Each size has its own customer price, optional trade price, stock and SKU.')} actions={<Button size="sm" variant="outline" icon={Plus} onClick={() => set('variants', [...form.variants, blankVariant(form.variants.length === 0)])}>{t('Ajouter', 'Add')}</Button>}>
              <div className="space-y-4">
                {form.variants.map((v, i) => (
                  <div key={v.key} className={cx('rounded-3xl border p-4', v.isDefault ? 'border-primary/50 bg-primary/5' : 'border-line')}>
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold">{v.volume || v.sku || `${t('Contenance', 'Size')} ${i + 1}`}</span>
                        {v.isDefault && <Badge tone="primary">{t('Par défaut', 'Default')}</Badge>}
                        {!v.isActive && <Badge tone="neutral">{t('Masquée', 'Hidden')}</Badge>}
                      </div>
                      <div className="flex items-center gap-1">
                        {!v.isDefault && <Button size="sm" variant="ghost" onClick={() => makeDefault(i)}>{t('Par défaut', 'Make default')}</Button>}
                        {v.id && <Button size="sm" variant="ghost" icon={PackagePlus} onClick={() => setStockFor(v)} disabled={false}>{t('Stock', 'Stock')}</Button>}
                        {form.variants.length > 1 && <Button size="icon" variant="ghost" icon={Trash2} className="text-bad" aria-label={t('Retirer', 'Remove')} onClick={() => set('variants', form.variants.filter((_, idx) => idx !== i))} />}
                      </div>
                    </div>
                    {/* Les deux prix côte à côte : ce que paie une cliente, et ce que paie un revendeur validé (prix fixe, quelle que soit la quantité) */}
                    <div className="mb-3 grid grid-cols-2 gap-3 rounded-2xl bg-soft p-3">
                      <Field label={t('Prix client', 'Customer price')} required hint={t('Prix affiché au public', 'Price shown to the public')}>
                        <MoneyInput cents={v.priceCents} onChange={(c) => setVariant(i, { priceCents: c ?? 0 })} />
                      </Field>
                      <Field
                        label={t('Prix vendeur', 'Trade price')}
                        error={v.resellerPriceCents != null && v.resellerPriceCents >= v.priceCents ? t('Doit être inférieur au prix client', 'Must be lower than the customer price') : undefined}
                        hint={
                          v.resellerPriceCents == null
                            ? t('Facultatif · fixe, quelle que soit la quantité', 'Optional · fixed, whatever the quantity')
                            : [
                                `−${Math.round((1 - v.resellerPriceCents / Math.max(v.priceCents, 1)) * 100)} % ${t('vs prix client', 'vs customer price')}`,
                                v.costCents != null && v.resellerPriceCents > 0 ? `${t('marge', 'margin')} ${Math.round(((v.resellerPriceCents - v.costCents) / v.resellerPriceCents) * 100)} %` : null,
                              ]
                                .filter(Boolean)
                                .join(' · ')
                        }
                      >
                        <MoneyInput cents={v.resellerPriceCents} onChange={(c) => setVariant(i, { resellerPriceCents: c })} placeholder={t('ex. 11,00', 'e.g. 11.00')} />
                      </Field>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <Field label={t('Contenance', 'Size')}><Input value={v.volume} onChange={(e) => setVariant(i, { volume: e.target.value })} placeholder="250 ml" /></Field>
                      <Field label="SKU" required><Input value={v.sku} onChange={(e) => setVariant(i, { sku: e.target.value })} placeholder="HUILE-250" /></Field>
                      <Field label={t('Prix barré', 'Compare-at')}><MoneyInput cents={v.compareAtCents} onChange={(c) => setVariant(i, { compareAtCents: c })} /></Field>
                      <Field label={v.id ? t('Stock (via « Stock »)', 'Stock (use “Stock”)') : t('Stock initial', 'Initial stock')}><Input type="number" min={0} value={v.stock} disabled={!!v.id || !editing} onChange={(e) => setVariant(i, { stock: Math.max(0, Number(e.target.value) || 0) })} /></Field>
                      <Field label={t("Seuil d'alerte", 'Alert threshold')}><Input type="number" min={0} value={v.lowStockThreshold} onChange={(e) => setVariant(i, { lowStockThreshold: Math.max(0, Number(e.target.value) || 0) })} /></Field>
                      <Field label={t('Poids (g)', 'Weight (g)')}><Input type="number" min={0} value={v.weightGrams} onChange={(e) => setVariant(i, { weightGrams: Math.max(0, Number(e.target.value) || 0) })} /></Field>
                      <Field label={t('Coût de revient', 'Cost')}><MoneyInput cents={v.costCents} onChange={(c) => setVariant(i, { costCents: c })} /></Field>
                      <Field label={t('Code-barres', 'Barcode')}><Input value={v.barcode} onChange={(e) => setVariant(i, { barcode: e.target.value })} /></Field>
                      <Field label={t('N° de lot', 'Batch no.')}><Input value={v.batchNumber} onChange={(e) => setVariant(i, { batchNumber: e.target.value })} /></Field>
                      <div className="sm:col-span-2"><LocalizedInput label={t('Nom affiché (facultatif)', 'Display name (optional)')} value={v.name} onChange={(l) => setVariant(i, { name: l })} /></div>
                    </div>
                    <div className="mt-3"><Switch checked={v.isActive} onChange={(c) => setVariant(i, { isActive: c })} label={t('Disponible à la vente', 'Available for sale')} /></div>
                  </div>
                ))}
              </div>
            </Section>

            {form.type === 'KIT' && (
              <Section title={t('Composition du kit', 'Kit contents')} actions={<Button size="sm" variant="outline" icon={Plus} onClick={() => setKitOpen(true)}>{t('Ajouter un produit', 'Add a product')}</Button>}>
                {!form.kitItems.length ? <p className="text-sm text-muted">{t('Ajoutez les produits qui composent ce kit. Le stock du kit suit celui de ses composants.', 'Add the products that make up this kit. Kit stock follows its components.')}</p> : (
                  <ul className="space-y-2">
                    {form.kitItems.map((k, i) => (
                      <li key={k.variantId} className="flex items-center gap-3 rounded-2xl border border-line p-3">
                        <span className="min-w-0 flex-1 truncate text-sm font-medium">{k.label}</span>
                        <input type="number" min={1} className="input !w-20 !py-1.5" value={k.quantity} onChange={(e) => set('kitItems', updateAt(form.kitItems, i, { quantity: Math.max(1, Number(e.target.value) || 1) }))} />
                        <Button size="icon" variant="ghost" icon={X} aria-label={t('Retirer', 'Remove')} onClick={() => set('kitItems', form.kitItems.filter((_, idx) => idx !== i))} />
                      </li>
                    ))}
                  </ul>
                )}
              </Section>
            )}

            <Section title={t('Photos', 'Photos')} description={t('La première photo sert de couverture. Chaque photo peut avoir son cadre.', 'The first photo is the cover. Each photo can have its own frame.')} actions={<Button size="sm" variant="outline" icon={ImagePlus} onClick={() => setMediaOpen(true)}>{t('Ajouter', 'Add')}</Button>}>
              {!form.images.length ? <p className="text-sm text-muted">{t('Aucune photo. Ajoutez-en depuis la médiathèque ou envoyez-en de nouvelles.', 'No photos yet. Add some from the library or upload new ones.')}</p> : (
                <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                  {form.images.map((im, i) => (
                    <li key={im.mediaId} className="space-y-2">
                      <div className="relative aspect-square p-2">
                        <div className={cx('h-full w-full overflow-hidden bg-soft', frameClass(im.frame))}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          {im.url && <img src={im.url} alt="" className="h-full w-full object-cover" />}
                        </div>
                        {i === 0 && <span className="absolute left-0 top-0 inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold text-on-primary"><Star className="h-3 w-3" />{t('Couverture', 'Cover')}</span>}
                      </div>
                      <Select value={im.frame} onChange={(e) => set('images', updateAt(form.images, i, { frame: e.target.value }))} className="!py-1.5 !text-xs">
                        {frames.map((f) => <option key={f} value={f}>{frameLabel(f, t)}</option>)}
                      </Select>
                      <div className="flex justify-between">
                        <Button size="icon" variant="ghost" icon={ArrowUp} aria-label="←" disabled={i === 0} onClick={() => set('images', moveItem(form.images, i, i - 1))} />
                        <Button size="icon" variant="ghost" icon={ArrowDown} aria-label="→" disabled={i === form.images.length - 1} onClick={() => set('images', moveItem(form.images, i, i + 1))} />
                        <Button size="icon" variant="ghost" icon={Trash2} className="text-bad" aria-label={t('Retirer', 'Remove')} onClick={() => set('images', form.images.filter((_, idx) => idx !== i))} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section title={t('Référencement (SEO)', 'SEO')} description={t('Laissez vide pour utiliser le nom et la description du produit.', 'Leave empty to use the product name and description.')}>
              <div className="space-y-4">
                <LocalizedInput label={t('Titre de la page', 'Page title')} value={form.seoTitle} onChange={(v) => set('seoTitle', v)} maxLength={70} />
                <LocalizedInput label={t('Description', 'Description')} multiline rows={2} value={form.seoDescription} onChange={(v) => set('seoDescription', v)} maxLength={170} />
              </div>
            </Section>
          </div>

          <div className="space-y-6 xl:sticky xl:top-20 xl:self-start">
            <Section title={t('Publication', 'Publishing')}>
              <div className="space-y-4">
                <Field label={t('Statut', 'Status')}>
                  <Select value={form.status} onChange={(e) => set('status', e.target.value as Form['status'])}>
                    <option value="DRAFT">{t('Brouillon', 'Draft')}</option>
                    <option value="PUBLISHED">{t('En ligne', 'Live')}</option>
                    <option value="SCHEDULED">{t('Programmé', 'Scheduled')}</option>
                    <option value="ARCHIVED">{t('Archivé', 'Archived')}</option>
                  </Select>
                </Field>
                {form.status === 'SCHEDULED' && <Field label={t('Mise en ligne le', 'Go live on')}><Input type="datetime-local" value={form.publishAt} onChange={(e) => set('publishAt', e.target.value)} /></Field>}
                <Field label={t('Type', 'Type')}>
                  <SegmentedControl value={form.type} onChange={(v) => set('type', v)} options={[{ value: 'SIMPLE', label: t('Produit', 'Product') }, { value: 'KIT', label: t('Kit', 'Kit') }]} />
                </Field>
                <Field label={t("Adresse de la page", 'Page address')} hint={isNew ? t('Générée depuis le nom si vide.', 'Generated from the name if empty.') : undefined}>
                  <Input value={form.slug} onChange={(e) => set('slug', e.target.value)} placeholder="huile-de-pousse" />
                </Field>
                <Switch checked={form.isFeatured} onChange={(v) => set('isFeatured', v)} label={t("Mettre en avant", 'Feature on the home page')} />
              </div>
            </Section>

            <Section title={t('Catégories', 'Categories')}>
              {!flatCats.length ? <p className="text-sm text-muted">{t("Aucune catégorie : créez-en dans « Catégories ».", 'No categories yet: create some under “Categories”.')}</p> : (
                <div className="max-h-64 space-y-1 overflow-y-auto">
                  {flatCats.map((c) => <Checkbox key={c.id} label={c.label} checked={form.categoryIds.includes(c.id)} onChange={(on) => set('categoryIds', on ? [...form.categoryIds, c.id] : form.categoryIds.filter((x) => x !== c.id))} />)}
                </div>
              )}
            </Section>

            <Section title={t('Produits associés', 'Related products')} actions={<Button size="sm" variant="outline" icon={Link2} onClick={() => setRelatedOpen(true)}>{t('Ajouter', 'Add')}</Button>}>
              {!form.related.length ? <p className="text-sm text-muted">{t('Suggérés sur la fiche produit.', 'Suggested on the product page.')}</p> : (
                <ul className="space-y-2">
                  {form.related.map((r) => (
                    <li key={r.id} className="flex items-center gap-3 rounded-2xl border border-line p-2.5">
                      <Thumb src={r.image} className="h-10 w-10" />
                      <span className="min-w-0 flex-1 truncate text-sm">{L(r.name)}</span>
                      <Button size="icon" variant="ghost" icon={X} aria-label={t('Retirer', 'Remove')} onClick={() => set('related', form.related.filter((x) => x.id !== r.id))} />
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </div>
        </div>
      </LockedForm>

      <MediaPicker open={mediaOpen} multiple onClose={() => setMediaOpen(false)} onSelect={(m) => { set('images', [...form.images, ...m.filter((x) => !form.images.some((i) => i.mediaId === x.id)).map((x) => ({ mediaId: x.id, frame: x.frame || 'ROUNDED', url: x.thumbUrl ?? x.url }))]); setMediaOpen(false); }} />
      <ProductPicker open={relatedOpen} onClose={() => setRelatedOpen(false)} exclude={[...(id ? [id] : []), ...form.related.map((r) => r.id)]} onPick={(items) => set('related', [...form.related, ...items])} />
      <KitPicker open={kitOpen} onClose={() => setKitOpen(false)} exclude={form.kitItems.map((k) => k.variantId)} onPick={(k) => set('kitItems', [...form.kitItems, k])} selfId={id} />
      <StockModal variant={stockFor} onClose={() => setStockFor(null)} onDone={() => qc.invalidateQueries({ queryKey: ['admin', 'product', id] })} />
    </>
  );
}

/** Choix d'une contenance d'un autre produit pour composer un kit */
function KitPicker({ open, onClose, onPick, exclude, selfId }: { open: boolean; onClose: () => void; onPick: (k: KitForm) => void; exclude: string[]; selfId?: string }) {
  const { t, L } = useI18n();
  const [picked, setPicked] = useState<PickedProduct | null>(null);
  const { data } = useQuery({ queryKey: ['admin', 'product', picked?.id], queryFn: () => api.get<ApiProduct>(`/admin/products/${picked!.id}`), enabled: !!picked });
  if (!picked) return <ProductPicker open={open} multiple={false} onClose={onClose} exclude={selfId ? [selfId] : []} onPick={(items) => setPicked(items[0] ?? null)} />;
  return (
    <Modal open={open} onClose={() => { setPicked(null); onClose(); }} title={L(picked.name)} description={t('Choisissez la contenance à inclure dans le kit.', 'Choose the size to include in the kit.')}>
      <ul className="space-y-2">
        {(data?.variants ?? []).filter((v) => v.id && !exclude.includes(v.id)).map((v) => (
          <li key={v.id}>
            <button type="button" className="flex w-full items-center justify-between rounded-2xl border border-line p-3 text-left text-sm transition hover:border-primary" onClick={() => { onPick({ variantId: v.id!, quantity: 1, label: `${L(picked.name)} · ${v.volume || L(v.name) || v.sku}` }); setPicked(null); onClose(); }}>
              <span>{v.volume || L(v.name) || v.sku}</span>
              <span className="text-muted">{v.sku}</span>
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

function StockModal({ variant, onClose, onDone }: { variant: VariantForm | null; onClose: () => void; onDone: () => void }) {
  const { t, dateTime } = useI18n();
  const toast = useToast();
  const [delta, setDelta] = useState(0);
  const [note, setNote] = useState('');
  const { data: moves, refetch } = useQuery({ queryKey: ['admin', 'stock-moves', variant?.id], queryFn: () => api.get<{ id: string; delta: number; reason?: string; note?: string | null; createdAt: string; stockAfter?: number }[]>(`/admin/variants/${variant!.id}/stock-movements`), enabled: !!variant?.id });
  const m = useMutation({
    mutationFn: () => api.post(`/admin/variants/${variant!.id}/stock`, { delta, ...(note.trim() ? { note: note.trim() } : {}) }),
    onSuccess: () => { toast.success(t('Stock mis à jour', 'Stock updated')); setDelta(0); setNote(''); refetch(); onDone(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Modal open={!!variant} onClose={onClose} size="lg" title={t('Ajuster le stock', 'Adjust stock')} description={variant ? `${variant.volume} ${variant.sku}` : undefined} footer={<><Button variant="outline" onClick={onClose}>{t('Fermer', 'Close')}</Button><Button loading={m.isPending} disabled={!delta} onClick={() => m.mutate()}>{delta > 0 ? '+' : ''}{delta || ''} {t('Appliquer', 'Apply')}</Button></>}>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-[160px_1fr]">
          <Field label={t('Variation', 'Change')} hint={t('+10 réassort, −2 casse', '+10 restock, −2 breakage')}><Input type="number" value={delta} onChange={(e) => setDelta(Math.trunc(Number(e.target.value) || 0))} /></Field>
          <Field label={t('Motif', 'Reason')}><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('Réassort fournisseur…', 'Supplier restock…')} /></Field>
        </div>
        {!!moves?.length && (
          <div>
            <p className="label">{t('Derniers mouvements', 'Recent movements')}</p>
            <ul className="max-h-56 divide-y divide-line/70 overflow-y-auto rounded-2xl border border-line text-sm">
              {moves.map((mv) => (
                <li key={mv.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="min-w-0 truncate text-muted">{mv.note || mv.reason || '—'} · {dateTime(mv.createdAt)}</span>
                  <span className={cx('font-semibold', mv.delta >= 0 ? 'text-ok' : 'text-bad')}>{mv.delta > 0 ? '+' : ''}{mv.delta}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Modal>
  );
}
