'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { Ban, Check, Clock, Download, FileText, Handshake, Images, Minus, PackageSearch, Plus, Receipt, Repeat, ShoppingBag, ShoppingCart, Sparkles, Store, XCircle } from 'lucide-react';
import { api, downloadFile, errorMessage } from '@/lib/api';
import { useCart } from '@/lib/cart';
import { cx } from '@/lib/format';
import { useDebounce } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import { CHANNELS, COUNTRIES, estimate, type ResellerProfile, type ResellerShippingMode, type ResellerTier } from '@/lib/reseller';
import type { Localized, MediaImage } from '@/lib/types';
import { Picture } from '@/components/site/picture';
import { Button } from '@/components/ui/button';
import { EditableSection } from '@/components/ui/editable-section';
import { Badge, EmptyState, ErrorState, PageLoader, SkeletonCards } from '@/components/ui/feedback';
import { Checkbox, Field, Input, Select, Switch } from '@/components/ui/form';
import { PageHeader, SearchInput, Tabs } from '@/components/ui/layout-bits';
import { useToast } from '@/components/ui/toast';

interface Me {
  profile: ResellerProfile | null;
  programEnabled?: boolean;
  needsTerms?: boolean;
  rules?: {
    minQty: number;
    firstOrder: boolean;
    firstOrderMinQty: number;
    reorderMinQty: number;
    tiers: ResellerTier[];
    allowPromoCodes: boolean;
    shippingMode: ResellerShippingMode;
    freeShippingFromCents: number;
    maxPerLine: number;
    locatorEnabled: boolean;
    termsSlug: string;
  };
  stats?: { paidOrders: number; totalCents: number; savedCents: number };
}

type Tab = 'order' | 'history' | 'kit' | 'preview' | 'profile';

interface CatalogueProduct {
  id: string;
  slug: string;
  name: Localized;
  subtitle: Localized | null;
  image: MediaImage | null;
  photos: { id: string; thumbUrl: string | null }[];
  variants: { id: string; sku: string; name: Localized | null; volume: string | null; priceCents: number; available: number }[];
}

export function ResellerSpace() {
  const { t, L, money } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>('order');
  const [accept, setAccept] = useState(false);
  const [busy, setBusy] = useState(false);
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['account', 'reseller', 'me'], queryFn: () => api.get<Me>('/account/reseller') });

  if (isLoading) return <PageLoader />;
  if (isError || !data) return <ErrorState onRetry={() => refetch()} />;
  const { profile, rules, stats } = data;
  const title = t('Espace revendeur', 'Reseller area');
  // Montants arrondis à l'euro dans les tuiles : lisibles en entier sur un petit écran
  const euros = (cents: number) => money(Math.round(cents / 100) * 100).replace(/[.,]00(?!\d)/, '');

  const notice = (icon: typeof Clock, heading: string, text: string, action?: React.ReactNode) => (
    <>
      <PageHeader title={title} />
      <div className="card"><EmptyState icon={icon} title={heading} text={text} action={action} /></div>
    </>
  );
  const apply = <Link href="/devenir-revendeur" className="btn btn-primary">{t('Devenir revendeur', 'Become a reseller')}</Link>;
  if (!profile || !rules) return notice(Handshake, t('Vous n’êtes pas encore revendeur', 'You are not a reseller yet'), t('Faites votre demande, nous en discuterons ensemble.', 'Apply and we will discuss it together.'), apply);
  if (profile.status === 'PENDING') return notice(Clock, t('Votre demande est à l’étude', 'Your application is being reviewed'), t('Nous vous contacterons très vite. Vous recevrez un e-mail à la validation.', 'We will contact you soon. You will get an email once approved.'));
  if (profile.status === 'REJECTED') return notice(XCircle, t('Demande non retenue', 'Application declined'), profile.decisionReason ?? t('Vous pouvez nous contacter ou refaire une demande.', 'You can contact us or apply again.'), apply);
  if (profile.status === 'SUSPENDED') return notice(Ban, t('Accès suspendu', 'Access suspended'), profile.decisionReason ?? t('Contactez-nous pour en savoir plus.', 'Contact us to find out more.'), <Link href="/contact" className="btn btn-outline">{t('Nous contacter', 'Contact us')}</Link>);
  if (!data.programEnabled) return notice(Handshake, t('Programme momentanément fermé', 'Programme temporarily closed'), t('Les commandes revendeurs sont en pause.', 'Reseller orders are paused.'));

  if (data.needsTerms) {
    const acceptTerms = async () => {
      setBusy(true);
      try {
        await api.post('/account/reseller/terms');
        await qc.invalidateQueries({ queryKey: ['account', 'reseller'] });
        qc.invalidateQueries({ queryKey: ['cart'] });
      } catch (e) {
        toast.error(errorMessage(e));
      } finally {
        setBusy(false);
      }
    };
    return (
      <>
        <PageHeader title={title} description={t('Dernière étape avant votre première commande.', 'One last step before your first order.')} />
        <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="card space-y-4 p-6">
          <Checkbox checked={accept} onChange={setAccept} label={<span>{t('J’accepte les ', 'I accept the ')}<Link href={`/${rules.termsSlug}`} target="_blank" className="text-primary underline">{t('conditions de vente revendeurs', 'reseller terms of sale')}</Link>.</span>} />
          <Button icon={Check} disabled={!accept} loading={busy} onClick={acceptTerms}>{t('Activer mon espace', 'Activate my area')}</Button>
        </motion.div>
      </>
    );
  }

  const tabs = [
    { key: 'order' as const, label: t('Commander', 'Order'), icon: ShoppingCart },
    { key: 'history' as const, label: t('Historique', 'History'), icon: Repeat },
    { key: 'kit' as const, label: t('Kit de vente', 'Sales kit'), icon: Images },
    { key: 'preview' as const, label: t('Nouveautés', 'Coming soon'), icon: Sparkles },
    { key: 'profile' as const, label: t('Ma fiche', 'My details'), icon: Store },
  ];

  return (
    <>
      <PageHeader eyebrow={t('Revendeur', 'Reseller')} title={profile.companyName} description={rules.firstOrder ? t(`Première commande : dès ${rules.minQty} articles.`, `First order: from ${rules.minQty} items.`) : t(`Vos commandes : dès ${rules.minQty} articles.`, `Your orders: from ${rules.minQty} items.`)} />
      {/* Tuiles compactes : les trois tiennent côte à côte, même sur un petit téléphone */}
      <dl className="mb-4 grid grid-cols-3 gap-2 sm:gap-4">
        {[
          { label: t('Commandes', 'Orders'), value: String(stats?.paidOrders ?? 0), icon: Receipt, tone: 'bg-primary/12 text-primary' },
          { label: t('Achats', 'Purchases'), value: euros(stats?.totalCents ?? 0), icon: ShoppingBag, tone: 'bg-primary/12 text-primary' },
          { label: t('Économies', 'Saved'), value: euros(stats?.savedCents ?? 0), icon: Sparkles, tone: 'bg-ok/12 text-ok' },
        ].map((s, i) => (
          <motion.div key={s.label} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06 }} className="card min-w-0 p-2.5 sm:p-4">
            <span className={cx('grid h-8 w-8 place-items-center rounded-xl', s.tone)}><s.icon className="h-4 w-4" /></span>
            <dt className="mt-2 truncate text-xs text-muted">{s.label}</dt>
            <dd className="truncate text-[15px] font-semibold tabular-nums sm:text-2xl">{s.value}</dd>
          </motion.div>
        ))}
      </dl>
      {/* Sur téléphone, les cinq rubriques tiennent sur une ligne, sans défilement */}
      <nav className="grid grid-cols-5 gap-1 sm:hidden">
        {tabs.map((item) => (
          <button key={item.key} type="button" onClick={() => setTab(item.key)} aria-current={tab === item.key ? 'page' : undefined} className={cx('relative flex min-w-0 flex-col items-center gap-1 rounded-2xl px-0.5 py-2 transition-colors', tab === item.key ? 'text-on-primary' : 'text-muted')}>
            {tab === item.key && <motion.span layoutId="reseller-tab" className="absolute inset-0 rounded-2xl bg-primary" />}
            <item.icon className="relative h-4 w-4" />
            <span className="relative text-center text-[10px] font-medium leading-tight">{item.label}</span>
          </button>
        ))}
      </nav>
      <Tabs className="hidden sm:block" value={tab} onChange={setTab} tabs={tabs} />
      <motion.div key={tab} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="mt-4">
        {tab === 'order' && <OrderPad rules={rules} customPercent={profile.customDiscountPercent} />}
        {tab === 'history' && <History onOrder={() => setTab('order')} />}
        {tab === 'kit' && <SalesKit />}
        {tab === 'preview' && <Preview />}
        {tab === 'profile' && <ProfileForms profile={profile} locatorEnabled={rules.locatorEnabled} />}
      </motion.div>
      <p className="mt-6 text-center text-xs text-muted">
        <Link href={`/${rules.termsSlug}`} target="_blank" className="underline hover:text-primary">{t('Conditions de vente revendeurs', 'Reseller terms of sale')}</Link>
        {' · '}
        {L({ fr: 'Les prix publics sont des prix conseillés : vous fixez librement vos prix de revente.', en: 'Retail prices are recommendations: you set your own resale prices.' })}
      </p>
    </>
  );
}

const useCatalogue = () => useQuery({ queryKey: ['account', 'reseller', 'catalogue'], queryFn: () => api.get<CatalogueProduct[]>('/account/reseller/catalogue') });

/** Commande rapide : toutes les références sur un écran, remise calculée en direct */
function OrderPad({ rules, customPercent }: { rules: NonNullable<Me['rules']>; customPercent: number | null }) {
  const { t, L, money } = useI18n();
  const toast = useToast();
  const { cart, refresh, openDrawer } = useCart();
  const { data, isLoading, isError, refetch } = useCatalogue();
  const [quantities, setQuantities] = useState<Record<string, number> | null>(null);
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const q = useDebounce(search).trim().toLowerCase();

  // La sélection suit le contenu du panier (y compris s'il est modifié dans le volet) : ce qui est affiché est ce qui sera commandé
  const inCart = cart?.lines.map((l) => `${l.variantId}:${l.quantity}`).join('|');
  useEffect(() => {
    if (inCart !== undefined) setQuantities(Object.fromEntries(inCart.split('|').filter(Boolean).map((line) => [line.split(':')[0], Number(line.split(':')[1])])));
  }, [inCart]);

  if (isLoading) return <SkeletonCards count={3} />;
  if (isError) return <ErrorState onRetry={() => refetch()} />;
  const products = data ?? [];
  if (!products.length) return <div className="card"><EmptyState icon={PackageSearch} title={t('Aucun produit disponible', 'No products available')} /></div>;

  const selected = quantities ?? {};
  const all = products.flatMap((p) => p.variants);
  const totalQty = all.reduce((s, v) => s + (selected[v.id] ?? 0), 0);
  const publicTotal = all.reduce((s, v) => s + (selected[v.id] ?? 0) * v.priceCents, 0);
  const r = estimate(rules, totalQty, rules.minQty, customPercent);
  const discount = Math.round((publicTotal * r.percent) / 100);
  const target = r.next?.qty ?? totalQty;
  const progress = Math.min(100, Math.round((totalQty / Math.max(target, 1)) * 100));
  const set = (id: string, n: number, max: number) => setQuantities((prev) => ({ ...(prev ?? {}), [id]: Math.max(0, Math.min(n, max, rules.maxPerLine)) }));

  const submit = async () => {
    const items = all.filter((v) => (selected[v.id] ?? 0) > 0).map((v) => ({ variantId: v.id, quantity: selected[v.id] }));
    if (!items.length) return;
    setSaving(true);
    try {
      const res = await api.post<{ added: number; problems: string[] }>('/account/reseller/cart', { items, replace: true });
      await refresh();
      res.problems.forEach((p) => toast.info(p));
      openDrawer();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const visible = products.filter((p) => !q || `${L(p.name)} ${p.variants.map((v) => v.sku).join(' ')}`.toLowerCase().includes(q));

  return (
    <div>
      <SearchInput compact value={search} onChange={setSearch} placeholder={t('Produit ou référence…', 'Product or SKU…')} className="mb-3 sm:max-w-sm" />
      <ul className="space-y-3">
        {visible.map((p, i) => (
          <motion.li key={p.id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.04 }} className="card p-3 sm:p-4">
            <div className="flex items-center gap-3">
              <span className="h-16 w-16 shrink-0 overflow-hidden rounded-2xl bg-soft"><Picture image={p.image} alt={L(p.name)} fit="contain" className="h-full w-full" sizes="64px" /></span>
              <div className="min-w-0">
                <h3 className="font-semibold leading-snug">{L(p.name)}</h3>
                {p.subtitle && L(p.subtitle) && <p className="truncate text-xs text-muted">{L(p.subtitle)}</p>}
              </div>
            </div>
            <ul className="mt-2 divide-y divide-line">
              {p.variants.map((v) => {
                const n = selected[v.id] ?? 0;
                const label = [...new Set([L(v.name), v.volume].filter(Boolean))].join(' · ') || v.sku;
                return (
                  <li key={v.id} className={cx('flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5', v.available <= 0 && 'opacity-55')}>
                    <div className="min-w-[13rem] flex-1">
                      <p className="text-sm font-medium">{label}</p>
                      <p className="text-xs text-muted">
                        {t('Conseillé', 'RRP')} {money(v.priceCents)}
                        {r.active && <strong className="ml-1.5 text-ok">→ {money(Math.round(v.priceCents * (1 - r.percent / 100)))}</strong>}
                        {v.available <= 0 ? <span className="ml-1.5 text-bad">{t('Épuisé', 'Out of stock')}</span> : v.available < 20 && <span className="ml-1.5 text-warn">{t(`Stock : ${v.available}`, `Stock: ${v.available}`)}</span>}
                      </p>
                    </div>
                    <div className="ml-auto flex items-center gap-1.5">
                      <button type="button" onClick={() => set(v.id, n - 1, v.available)} disabled={n <= 0} className="grid h-9 w-9 place-items-center rounded-full border border-line transition active:scale-90 disabled:opacity-40" aria-label={t('Diminuer', 'Decrease')}><Minus className="h-4 w-4" /></button>
                      <input value={n} inputMode="numeric" disabled={v.available <= 0} onFocus={(e) => e.target.select()} onChange={(e) => set(v.id, Number(e.target.value.replace(/\D/g, '')), v.available)} aria-label={`${t('Quantité', 'Quantity')} ${label}`} className={cx('input !w-14 !px-1 !py-1.5 text-center tabular-nums', n > 0 && '!border-primary font-semibold text-primary')} />
                      <button type="button" onClick={() => set(v.id, n + 1, v.available)} disabled={n >= Math.min(v.available, rules.maxPerLine)} className="grid h-9 w-9 place-items-center rounded-full border border-line transition active:scale-90 disabled:opacity-40" aria-label={t('Augmenter', 'Increase')}><Plus className="h-4 w-4" /></button>
                      <button type="button" onClick={() => set(v.id, n + 6, v.available)} disabled={n >= Math.min(v.available, rules.maxPerLine)} className="h-9 rounded-full bg-soft px-3 text-xs font-semibold transition active:scale-90 disabled:opacity-40">+6</button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </motion.li>
        ))}
      </ul>

      {/* Récapitulatif toujours visible, au-dessus de la barre de navigation mobile */}
      <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 mt-4 lg:bottom-4">
        <motion.div initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="card p-3 shadow-2xl sm:p-4">
          <div className="h-1.5 overflow-hidden rounded-full bg-soft">
            <motion.div className={cx('h-full rounded-full', r.active ? 'bg-ok' : 'bg-primary')} animate={{ width: `${progress}%` }} transition={{ type: 'spring', stiffness: 90, damping: 18 }} />
          </div>
          <p className="mt-2 text-xs text-muted">
            {!r.active ? (
              t(`Encore ${rules.minQty - totalQty} article(s) pour débloquer −${r.next?.percent} %`, `${rules.minQty - totalQty} more item(s) to unlock −${r.next?.percent}%`)
            ) : r.next ? (
              <><strong className="text-ok">−{r.percent} %</strong> {t(`· encore ${r.next.qty - totalQty} pour −${r.next.percent} %`, `· ${r.next.qty - totalQty} more for −${r.next.percent}%`)}</>
            ) : (
              <strong className="text-ok">{t(`Meilleure remise obtenue : −${r.percent} %`, `Best discount reached: −${r.percent}%`)}</strong>
            )}
          </p>
          <div className="mt-2 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-muted">{totalQty} {t('article(s)', 'item(s)')}{discount > 0 && <> · <s>{money(publicTotal)}</s></>}</p>
              <AnimatePresence mode="popLayout">
                <motion.p key={publicTotal - discount} initial={{ y: 8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="text-xl font-semibold text-primary">{money(publicTotal - discount)}</motion.p>
              </AnimatePresence>
            </div>
            <Button icon={ShoppingCart} loading={saving} disabled={!totalQty} onClick={submit}>{cart?.lines.length ? t('Mettre à jour', 'Update') : t('Mettre au panier', 'Add to cart')}</Button>
          </div>
        </motion.div>
      </div>
    </div>
  );
}

interface PastOrder {
  id: string;
  number: string;
  createdAt: string;
  totalCents: number;
  discountCents: number;
  itemCount: number;
  paymentStatus: string;
  status: string;
  lines: { variantId: string | null; name: Localized; variantName: Localized | null; quantity: number }[];
}

function History({ onOrder }: { onOrder: () => void }) {
  const { t, L, money, date } = useI18n();
  const toast = useToast();
  const { refresh, openDrawer } = useCart();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['account', 'reseller', 'orders'], queryFn: () => api.get<PastOrder[]>('/account/reseller/orders') });

  const reorder = async (id: string) => {
    setBusy(id);
    try {
      const res = await api.post<{ added: number; problems: string[] }>(`/account/reseller/orders/${id}/reorder`);
      await refresh();
      qc.removeQueries({ queryKey: ['account', 'reseller', 'catalogue'] });
      res.problems.forEach((p) => toast.info(p));
      openDrawer();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  if (isLoading) return <SkeletonCards count={2} />;
  if (isError) return <ErrorState onRetry={() => refetch()} />;
  if (!data?.length) return <div className="card"><EmptyState icon={Receipt} title={t('Pas encore de commande', 'No orders yet')} action={<Button onClick={onOrder}>{t('Passer ma première commande', 'Place my first order')}</Button>} /></div>;

  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {data.map((o, i) => (
        <motion.li key={o.id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.05 }} className="card flex flex-col p-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <Link href={`/compte/commandes/${o.id}`} className="font-semibold hover:text-primary">{o.number}</Link>
              <p className="text-xs text-muted">{date(o.createdAt)}</p>
            </div>
            <Badge tone={o.status === 'CANCELLED' ? 'danger' : o.paymentStatus === 'PAID' ? 'success' : 'warning'}>{o.status === 'CANCELLED' ? t('Annulée', 'Cancelled') : o.paymentStatus === 'PAID' ? t('Payée', 'Paid') : t('Non payée', 'Unpaid')}</Badge>
          </div>
          <p className="mt-2 line-clamp-2 text-sm text-muted">{o.lines.map((l) => `${l.quantity} × ${L(l.name)}${l.variantName && L(l.variantName) ? ` ${L(l.variantName)}` : ''}`).join(', ')}</p>
          <div className="mt-auto flex items-center justify-between gap-2 pt-3">
            <p><span className="text-lg font-semibold">{money(o.totalCents)}</span> <span className="text-xs text-muted">· {o.itemCount} {t('articles', 'items')}</span></p>
            <Button size="sm" variant="outline" icon={Repeat} loading={busy === o.id} onClick={() => reorder(o.id)}>{t('Recommander', 'Reorder')}</Button>
          </div>
        </motion.li>
      ))}
    </ul>
  );
}

function SalesKit() {
  const { t, L, locale } = useI18n();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const { data, isLoading, isError, refetch } = useCatalogue();

  const get = async (key: string, path: string, filename: string) => {
    setBusy(key);
    try {
      await downloadFile(path, filename, { lang: locale });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  if (isLoading) return <SkeletonCards count={3} />;
  if (isError) return <ErrorState onRetry={() => refetch()} />;

  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {(data ?? []).map((p, i) => (
        <motion.li key={p.id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.04 }} className="card p-4">
          <h3 className="font-semibold">{L(p.name)}</h3>
          {p.photos.length ? (
            <div className="-mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1 scrollbar-none">
              {p.photos.map((photo, n) => (
                <motion.button key={photo.id} type="button" whileTap={{ scale: 0.94 }} onClick={() => get(photo.id, `/account/reseller/photos/${photo.id}`, `${p.slug}-${n + 1}.jpg`)} className="group relative h-24 w-24 shrink-0 overflow-hidden rounded-2xl bg-soft" aria-label={t(`Télécharger la photo ${n + 1}`, `Download photo ${n + 1}`)}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {photo.thumbUrl && <img src={photo.thumbUrl} alt="" className="h-full w-full object-cover transition-transform group-hover:scale-110" loading="lazy" />}
                  <span className="absolute bottom-1.5 right-1.5 grid h-7 w-7 place-items-center rounded-full bg-canvas/90 text-primary shadow">{busy === photo.id ? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-primary border-t-transparent" /> : <Download className="h-3.5 w-3.5" />}</span>
                </motion.button>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-sm text-muted">{t('Photos bientôt disponibles.', 'Photos coming soon.')}</p>
          )}
          <Button className="mt-3 w-full" size="sm" variant="outline" icon={FileText} loading={busy === p.id} onClick={() => get(p.id, `/account/reseller/products/${p.id}/sheet`, `fiche-${p.slug}.pdf`)}>{t('Fiche produit (PDF)', 'Product sheet (PDF)')}</Button>
        </motion.li>
      ))}
    </ul>
  );
}

interface Upcoming {
  id: string;
  name: Localized;
  shortDescription: Localized | null;
  publishAt: string;
  image: MediaImage | null;
  priceFromCents: number | null;
}

function Preview() {
  const { t, L, money, date } = useI18n();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['account', 'reseller', 'preview'], queryFn: () => api.get<Upcoming[]>('/account/reseller/preview') });
  if (isLoading) return <SkeletonCards count={2} />;
  if (isError) return <ErrorState onRetry={() => refetch()} />;
  if (!data?.length) return <div className="card"><EmptyState icon={Sparkles} title={t('Pas de nouveauté annoncée', 'Nothing announced yet')} text={t('Les prochaines sorties apparaîtront ici avant tout le monde.', 'Upcoming launches will show up here first.')} /></div>;
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {data.map((p, i) => {
        const days = Math.max(1, Math.ceil((new Date(p.publishAt).getTime() - Date.now()) / 86_400_000));
        return (
          <motion.li key={p.id} initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: i * 0.06 }} className="card overflow-hidden">
            <div className="relative aspect-[4/3] bg-soft">
              <Picture image={p.image} alt={L(p.name)} fit="contain" className="h-full w-full" sizes="(max-width: 640px) 100vw, 400px" />
              <span className="absolute left-3 top-3"><Badge tone="primary" solid>{t(`Dans ${days} j`, `In ${days} d`)}</Badge></span>
            </div>
            <div className="p-4">
              <h3 className="font-semibold">{L(p.name)}</h3>
              {p.shortDescription && <p className="mt-1 line-clamp-3 text-sm text-muted">{L(p.shortDescription)}</p>}
              <p className="mt-2 text-sm">{t('Sortie le', 'Launches on')} {date(p.publishAt)}{p.priceFromCents != null && <> · {t('dès', 'from')} {money(p.priceFromCents)}</>}</p>
            </div>
          </motion.li>
        );
      })}
    </ul>
  );
}

/** Fiches enregistrées : verrouillées tant que « Modifier » n'est pas pressé */
function ProfileForms({ profile, locatorEnabled }: { profile: ResellerProfile; locatorEnabled: boolean }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const companyOf = () => ({ companyName: profile.companyName, siret: profile.siret ?? '', vatNumber: profile.vatNumber ?? '', line1: profile.line1 ?? '', postalCode: profile.postalCode ?? '', city: profile.city, country: profile.country, phone: profile.phone });
  const locatorOf = () => ({ showInLocator: profile.showInLocator, publicName: profile.publicName ?? profile.companyName, publicAddress: profile.publicAddress ?? profile.line1 ?? '', publicPostalCode: profile.publicPostalCode ?? profile.postalCode ?? '', publicCity: profile.publicCity ?? profile.city, publicPhone: profile.publicPhone ?? '', website: profile.website ?? '', instagram: profile.instagram ?? '' });
  const [company, setCompany] = useState(companyOf);
  const [locator, setLocator] = useState(locatorOf);
  const saved = () => qc.invalidateQueries({ queryKey: ['account', 'reseller'] });
  const c = (k: keyof ReturnType<typeof companyOf>) => ({ value: company[k], onChange: (e: { target: { value: string } }) => setCompany((f) => ({ ...f, [k]: e.target.value })) });
  const p = (k: Exclude<keyof ReturnType<typeof locatorOf>, 'showInLocator'>) => ({ value: locator[k], onChange: (e: { target: { value: string } }) => setLocator((f) => ({ ...f, [k]: e.target.value })) });

  return (
    <div className="space-y-4">
      <EditableSection title={t('Mon entreprise', 'My company')} description={`${profile.firstName} ${profile.lastName} · ${profile.email} · ${CHANNELS[profile.salesChannel] ? t(CHANNELS[profile.salesChannel].fr, CHANNELS[profile.salesChannel].en) : ''}`} onSave={async () => { await api.patch('/account/reseller/company', company); await saved(); }} onCancel={() => setCompany(companyOf())}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('Raison sociale', 'Company name')}><Input {...c('companyName')} /></Field>
          <Field label={t('Téléphone', 'Phone')}><Input type="tel" {...c('phone')} /></Field>
          <Field label={company.country === 'FR' ? 'SIRET' : t('N° d’immatriculation', 'Registration number')}><Input {...c('siret')} /></Field>
          <Field label={t('N° de TVA', 'VAT number')}><Input {...c('vatNumber')} /></Field>
          <Field label={t('Adresse', 'Address')} className="sm:col-span-2"><Input {...c('line1')} /></Field>
          <Field label={t('Code postal', 'Postcode')}><Input {...c('postalCode')} /></Field>
          <Field label={t('Ville', 'City')}><Input {...c('city')} /></Field>
          <Field label={t('Pays', 'Country')}><Select {...c('country')}>{COUNTRIES.map(([code, fr, en]) => <option key={code} value={code}>{t(fr, en)}</option>)}</Select></Field>
        </div>
      </EditableSection>

      {locatorEnabled && (
        <EditableSection title={t('Page « Où nous trouver »', '“Where to find us” page')} description={t('Choisissez ce que le public peut voir. Rien n’est publié sans votre accord.', 'Choose what the public can see. Nothing is published without your consent.')} badge={<Badge tone={profile.showInLocator ? 'success' : 'neutral'}>{profile.showInLocator ? t('Visible', 'Visible') : t('Masquée', 'Hidden')}</Badge>} onSave={async () => { await api.patch('/account/reseller/locator', locator); await saved(); }} onCancel={() => setLocator(locatorOf())}>
          <Switch checked={locator.showInLocator} onChange={(v) => setLocator((f) => ({ ...f, showInLocator: v }))} label={t('Afficher mon point de vente', 'Show my store')} />
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label={t('Nom affiché', 'Display name')}><Input {...p('publicName')} /></Field>
            <Field label={t('Téléphone public', 'Public phone')}><Input type="tel" {...p('publicPhone')} /></Field>
            <Field label={t('Adresse', 'Address')} className="sm:col-span-2"><Input {...p('publicAddress')} /></Field>
            <Field label={t('Code postal', 'Postcode')}><Input {...p('publicPostalCode')} /></Field>
            <Field label={t('Ville', 'City')}><Input {...p('publicCity')} /></Field>
            <Field label={t('Site web', 'Website')}><Input type="url" placeholder="https://" {...p('website')} /></Field>
            <Field label="Instagram"><Input placeholder="moncompte" {...p('instagram')} /></Field>
          </div>
        </EditableSection>
      )}
    </div>
  );
}
