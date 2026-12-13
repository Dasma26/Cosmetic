'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { sortTiers, type ResellerAdvantage, type ResellerRules, type ResellerShippingMode, type ResellerTier } from '@/lib/reseller';
import type { Localized } from '@/lib/types';
import { useSettings } from '@/components/admin/settings-sections';
import { Button } from '@/components/ui/button';
import { ErrorState, PageLoader } from '@/components/ui/feedback';
import { Field, Input, MoneyInput, SegmentedControl, Select, Switch, Textarea } from '@/components/ui/form';
import { PageHeader, Section } from '@/components/ui/layout-bits';
import { useConfirm } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';
import { LockedForm } from '../bits';

interface Margin {
  id: string;
  productId: string;
  productName: Localized;
  variantName: Localized | null;
  volume: string | null;
  sku: string;
  priceCents: number;
  costCents: number | null;
}

export function ResellerRulesPage() {
  const { t } = useI18n();
  const { data, isLoading, isError, refetch } = useSettings();
  const [version, setVersion] = useState(0);
  if (isLoading) return <PageLoader />;
  const rules = (data?.settings as unknown as { reseller?: ResellerRules } | undefined)?.reseller;
  if (isError || !rules) return <ErrorState message={t('Impossible de charger les règles.', 'Unable to load the rules.')} onRetry={() => refetch()} />;
  return <Editor key={version} saved={rules} onReload={() => setVersion((v) => v + 1)} />;
}

/** Champ numérique entier : peut être vidé pendant la saisie */
function IntInput({ value, onChange, suffix }: { value: number; onChange: (n: number) => void; suffix?: string }) {
  return (
    <div className="relative">
      <input className={cx('input tabular-nums', suffix && 'pr-10')} inputMode="numeric" value={Number.isNaN(value) ? '' : value} onChange={(e) => { const v = e.target.value.replace(/\D/g, ''); onChange(v === '' ? NaN : Number(v)); }} />
      {suffix && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted">{suffix}</span>}
    </div>
  );
}

function Editor({ saved, onReload }: { saved: ResellerRules; onReload: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const confirm = useConfirm();
  const qc = useQueryClient();
  const { isAdmin, can } = useAuth();
  const [d, setD] = useState<ResellerRules>(saved);
  const [editing, setEditing] = useState(false);
  const set = <K extends keyof ResellerRules>(k: K, v: ResellerRules[K]) => setD((p) => ({ ...p, [k]: v }));
  const setTier = (id: string, patch: Partial<ResellerTier>) => setD((p) => ({ ...p, tiers: p.tiers.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
  const setAdvantage = (i: number, patch: Partial<ResellerAdvantage>) => setD((p) => ({ ...p, advantages: p.advantages.map((a, n) => (n === i ? { ...a, ...patch } : a)) }));
  const done = () => {
    qc.invalidateQueries({ queryKey: ['admin', 'settings'] });
    qc.invalidateQueries({ queryKey: ['reseller'] });
    qc.invalidateQueries({ queryKey: ['site-config'] });
  };

  const save = async () => {
    await api.patch('/admin/settings/reseller', { ...d, tiers: sortTiers(d.tiers) });
    done();
    setEditing(false);
    toast.success(t('Règles enregistrées : elles s’appliquent immédiatement', 'Rules saved: they apply immediately'));
  };

  const reset = async () => {
    if (!(await confirm({ title: t('Revenir aux règles de départ ?', 'Restore the starting rules?'), message: t('Paliers, minimums, textes et avantages retrouvent leurs valeurs d’origine.', 'Tiers, minimums, texts and benefits go back to their defaults.'), confirmLabel: t('Restaurer', 'Restore'), danger: true }))) return;
    try {
      await api.post('/admin/settings/reseller/reset');
      await qc.invalidateQueries({ queryKey: ['admin', 'settings'] });
      done();
      onReload();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const localized = (value: Localized, onChange: (v: Localized) => void, area?: boolean) => (
    <div className="grid gap-2 sm:grid-cols-2">
      {(['fr', 'en'] as const).map((l) => (
        <div key={l} className="relative">
          <span className="pointer-events-none absolute right-3 top-2 text-[10px] font-semibold uppercase text-muted">{l}</span>
          {area ? <Textarea rows={3} value={value?.[l] ?? ''} onChange={(e) => onChange({ ...value, [l]: e.target.value })} /> : <Input className="pr-9" value={value?.[l] ?? ''} onChange={(e) => onChange({ ...value, [l]: e.target.value })} />}
        </div>
      ))}
    </div>
  );

  return (
    <>
      <PageHeader back={{ href: '/admin/revendeurs', label: t('Revendeurs', 'Resellers') }} title={t('Règles revendeurs', 'Reseller rules')} description={t('Quantités, remises et avantages. Tout changement s’applique tout de suite au site et aux paniers.', 'Quantities, discounts and benefits. Changes apply immediately to the site and carts.')} />
      <LockedForm editing={editing} onEdit={() => setEditing(true)} onCancel={() => { setD(saved); setEditing(false); }} onSave={save} canEdit={can('settings')} extra={editing ? <Button variant="ghost" size="sm" icon={RotateCcw} onClick={reset}>{t('Valeurs de départ', 'Defaults')}</Button> : undefined}>
        <Section title={t('Programme', 'Programme')}>
          <div className="space-y-4">
            <Switch checked={d.enabled} onChange={(v) => set('enabled', v)} label={t('Programme revendeurs ouvert', 'Reseller programme open')} description={t('Fermé : la page publique et les tarifs pro sont désactivés.', 'Closed: public page and trade prices are turned off.')} />
            <Switch checked={d.locatorEnabled} onChange={(v) => set('locatorEnabled', v)} label={t('Page « Où nous trouver »', '“Where to find us” page')} />
            <Field label={t('Texte d’accroche', 'Introduction')}>{localized(d.intro, (v) => set('intro', v), true)}</Field>
          </div>
        </Section>

        <Section title={t('Quantités minimales', 'Minimum quantities')} description={t('Nombre total d’articles, tous produits confondus.', 'Total number of items, all products combined.')}>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={t('Première commande', 'First order')}><IntInput value={d.firstOrderMinQty} onChange={(v) => set('firstOrderMinQty', v)} /></Field>
            <Field label={t('Commandes suivantes', 'Next orders')}><IntInput value={d.reorderMinQty} onChange={(v) => set('reorderMinQty', v)} /></Field>
            <Field label={t('Maximum par article', 'Maximum per item')} hint={t('20 pour le grand public', '20 for the public')}><IntInput value={d.maxPerLine} onChange={(v) => set('maxPerLine', v)} /></Field>
          </div>
        </Section>

        <Section title={t('Paliers de remise', 'Discount tiers')} actions={editing && d.tiers.length < 6 ? <Button size="sm" variant="outline" icon={Plus} onClick={() => set('tiers', [...d.tiers, { id: `p${Date.now().toString(36)}`, name: { fr: 'Nouveau', en: 'New' }, minQty: (Math.max(0, ...d.tiers.map((x) => x.minQty || 0)) || 0) + 60, percent: Math.min(90, (Math.max(0, ...d.tiers.map((x) => x.percent || 0)) || 0) + 5) }])}>{t('Ajouter', 'Add')}</Button> : undefined}>
          <ul className="space-y-3">
            <AnimatePresence initial={false}>
              {d.tiers.map((tier) => (
                <motion.li key={tier.id} layout initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -40 }} className="rounded-2xl border border-line p-3">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">{localized(tier.name, (name) => setTier(tier.id, { name }))}</div>
                    <Button variant="ghost" size="icon" icon={Trash2} disabled={d.tiers.length <= 1} onClick={() => set('tiers', d.tiers.filter((x) => x.id !== tier.id))} aria-label={t('Supprimer le palier', 'Delete tier')} />
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <Field label={t('À partir de', 'From')}><IntInput value={tier.minQty} onChange={(minQty) => setTier(tier.id, { minQty })} suffix={t('art.', 'pcs')} /></Field>
                    <Field label={t('Remise', 'Discount')}><IntInput value={tier.percent} onChange={(percent) => setTier(tier.id, { percent })} suffix="%" /></Field>
                  </div>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </Section>

        <Section title={t('Livraison, codes promo et marge', 'Shipping, promo codes and margin')}>
          <div className="space-y-4">
            <div>
              <span className="label">{t('Livraison des commandes revendeurs', 'Shipping for reseller orders')}</span>
              <Select value={d.shippingMode} onChange={(e) => set('shippingMode', e.target.value as ResellerShippingMode)}>
                <option value="SHOP">{t('Même règle que la boutique', 'Same rule as the shop')}</option>
                <option value="CUSTOM">{t('Offerte à partir d’un montant', 'Free from a set amount')}</option>
                <option value="PAID">{t('Toujours payante', 'Always charged')}</option>
              </Select>
            </div>
            {d.shippingMode === 'CUSTOM' && <Field label={t('Offerte à partir de (après remise)', 'Free from (after discount)')}><MoneyInput cents={d.freeShippingFromCents} onChange={(v) => set('freeShippingFromCents', v ?? 0)} /></Field>}
            <Switch checked={d.allowPromoCodes} onChange={(v) => set('allowPromoCodes', v)} label={t('Autoriser les codes promo en plus', 'Allow promo codes on top')} description={t('Désactivé : la remise revendeur ne se cumule pas.', 'Off: the trade discount cannot be combined.')} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('Marge minimale souhaitée', 'Minimum margin wanted')} hint={t('Alerte dans le simulateur ci-dessous', 'Alerts in the simulator below')}><IntInput value={d.minMarginPercent} onChange={(v) => set('minMarginPercent', v)} suffix="%" /></Field>
              <Field label={t('Avant-première (jours)', 'Early preview (days)')} hint={t('Produits programmés visibles avant leur sortie', 'Scheduled products visible before launch')}><IntInput value={d.previewDays} onChange={(v) => set('previewDays', v)} /></Field>
            </div>
          </div>
        </Section>

        <Section title={t('Avantages affichés', 'Benefits shown')} actions={editing && d.advantages.length < 8 ? <Button size="sm" variant="outline" icon={Plus} onClick={() => set('advantages', [...d.advantages, { icon: 'check', title: { fr: 'Nouvel avantage', en: 'New benefit' }, text: { fr: '', en: '' } }])}>{t('Ajouter', 'Add')}</Button> : undefined}>
          <ul className="space-y-3">
            {d.advantages.map((a, i) => (
              <li key={i} className="space-y-2 rounded-2xl border border-line p-3">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">{localized(a.title, (title) => setAdvantage(i, { title }))}</div>
                  <Button variant="ghost" size="icon" icon={Trash2} onClick={() => set('advantages', d.advantages.filter((_, n) => n !== i))} aria-label={t('Supprimer l’avantage', 'Delete benefit')} />
                </div>
                {localized(a.text, (text) => setAdvantage(i, { text }), true)}
              </li>
            ))}
          </ul>
        </Section>
      </LockedForm>

      {isAdmin && <Margins rules={d} />}
    </>
  );
}

/** Ce qu'il reste sur chaque produit après la remise : suit les valeurs en cours de saisie */
function Margins({ rules }: { rules: ResellerRules }) {
  const { t, L, money } = useI18n();
  const { data } = useQuery({ queryKey: ['admin', 'resellers', 'margins'], queryFn: () => api.get<Margin[]>('/admin/resellers/margins'), retry: false });
  if (!data?.length) return null;
  const tiers = sortTiers(rules.tiers).filter((x) => x.percent > 0);
  const known = data.filter((v) => v.costCents != null);
  const margin = (v: Margin, percent: number) => {
    const price = v.priceCents * (1 - percent / 100);
    return price > 0 ? Math.round(((price - (v.costCents ?? 0)) / price) * 100) : 0;
  };
  const top = tiers[tiers.length - 1];
  const weak = top ? known.filter((v) => margin(v, top.percent) < rules.minMarginPercent) : [];
  const missing = data.length - known.length;

  return (
    <Section className="mt-6" title={t('Simulateur de marge', 'Margin simulator')} description={t('Votre marge sur le prix revendeur, palier par palier (hors frais).', 'Your margin on the trade price, tier by tier (before fees).')}>
      <motion.p key={weak.length} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={cx('mb-4 flex items-start gap-2 rounded-2xl p-3 text-sm', weak.length ? 'bg-bad/10' : known.length ? 'bg-ok/10' : 'bg-soft')}>
        {weak.length ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-bad" /> : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok" />}
        <span>
          {!known.length
            ? t('Renseignez le coût de revient des produits pour voir vos marges.', 'Add product cost prices to see your margins.')
            : weak.length
              ? t(`${weak.length} référence(s) passent sous ${rules.minMarginPercent} % de marge au palier le plus élevé.`, `${weak.length} item(s) fall below a ${rules.minMarginPercent}% margin at the top tier.`)
              : t(`Toutes les références renseignées restent au-dessus de ${rules.minMarginPercent} % de marge.`, `All items with a cost stay above a ${rules.minMarginPercent}% margin.`)}
          {missing > 0 && known.length > 0 && <span className="text-muted"> {t(`${missing} sans coût de revient.`, `${missing} without a cost price.`)}</span>}
        </span>
      </motion.p>
      <ul className="grid gap-3 md:grid-cols-2">
        {data.map((v) => (
          <li key={v.id} className="min-w-0 rounded-2xl border border-line p-3">
            <Link href={`/admin/produits/${v.productId}`} className="block truncate text-sm font-semibold hover:text-primary">{[...new Set([L(v.productName), L(v.variantName), v.volume].filter(Boolean))].join(' · ')}</Link>
            <p className="text-xs text-muted">{t('Public', 'Retail')} {money(v.priceCents)} · {v.costCents != null ? `${t('coût', 'cost')} ${money(v.costCents)}` : t('coût non renseigné', 'no cost price')}</p>
            <div className="mt-2 grid gap-1" style={{ gridTemplateColumns: `repeat(${Math.max(tiers.length, 1)}, minmax(0, 1fr))` }}>
              {tiers.map((tier) => {
                const m = v.costCents != null ? margin(v, tier.percent) : null;
                return (
                  <span key={tier.id} className={cx('min-w-0 rounded-xl px-0.5 py-1.5 text-center [container-type:inline-size]', m == null ? 'bg-soft' : m < rules.minMarginPercent ? 'bg-bad/12' : 'bg-ok/12')}>
                    <span className="block text-[clamp(0.55rem,14cqw,0.7rem)] text-muted">−{tier.percent} %</span>
                    <span className="block whitespace-nowrap text-[clamp(0.6rem,17cqw,0.875rem)] font-semibold">{money(Math.round(v.priceCents * (1 - tier.percent / 100)))}</span>
                    <span className={cx('block text-[clamp(0.55rem,14cqw,0.7rem)] font-medium leading-tight', m == null ? 'text-muted' : m < rules.minMarginPercent ? 'text-bad' : 'text-ok')}>{m == null ? '—' : t(`marge ${m} %`, `${m}% margin`)}</span>
                  </span>
                );
              })}
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}
