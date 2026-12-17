'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import type { ResellerAdvantage, ResellerRules, ResellerShippingMode } from '@/lib/reseller';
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
  resellerPriceCents: number | null;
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
  const setAdvantage = (i: number, patch: Partial<ResellerAdvantage>) => setD((p) => ({ ...p, advantages: p.advantages.map((a, n) => (n === i ? { ...a, ...patch } : a)) }));
  const done = () => {
    qc.invalidateQueries({ queryKey: ['admin', 'settings'] });
    qc.invalidateQueries({ queryKey: ['reseller'] });
    qc.invalidateQueries({ queryKey: ['site-config'] });
  };

  const save = async () => {
    await api.patch('/admin/settings/reseller', d);
    done();
    setEditing(false);
    toast.success(t('Règles enregistrées : elles s’appliquent immédiatement', 'Rules saved: they apply immediately'));
  };

  const reset = async () => {
    if (!(await confirm({ title: t('Revenir aux règles de départ ?', 'Restore the starting rules?'), message: t('Minimums, textes et avantages retrouvent leurs valeurs d’origine. Les prix vendeur des produits ne changent pas.', 'Minimums, texts and benefits go back to their defaults. Product trade prices are unchanged.'), confirmLabel: t('Restaurer', 'Restore'), danger: true }))) return;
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
      <PageHeader back={{ href: '/admin/revendeurs', label: t('Revendeurs', 'Resellers') }} title={t('Règles revendeurs', 'Reseller rules')} description={t('Minimums de commande, livraison et avantages. Les prix vendeur se saisissent sur chaque fiche produit. Tout changement s’applique tout de suite.', 'Order minimums, shipping and benefits. Trade prices are set on each product. Changes apply immediately.')} />
      <LockedForm editing={editing} onEdit={() => setEditing(true)} onCancel={() => { setD(saved); setEditing(false); }} onSave={save} canEdit={can('settings')} extra={editing ? <Button variant="ghost" size="sm" icon={RotateCcw} onClick={reset}>{t('Valeurs de départ', 'Defaults')}</Button> : undefined}>
        <Section title={t('Programme', 'Programme')}>
          <div className="space-y-4">
            <Switch checked={d.enabled} onChange={(v) => set('enabled', v)} label={t('Programme revendeurs ouvert', 'Reseller programme open')} description={t('Fermé : la page publique et les prix vendeur sont désactivés.', 'Closed: public page and trade prices are turned off.')} />
            <Switch checked={d.locatorEnabled} onChange={(v) => set('locatorEnabled', v)} label={t('Page « Où nous trouver »', '“Where to find us” page')} />
            <Field label={t('Texte d’accroche', 'Introduction')}>{localized(d.intro, (v) => set('intro', v), true)}</Field>
          </div>
        </Section>

        <Section title={t('Minimum de commande', 'Order minimum')} description={t('Nombre total d’articles (tous produits confondus) pour que le prix vendeur s’applique. Mettez 1 pour supprimer tout minimum.', 'Total number of items (all products combined) needed for the trade price to apply. Set 1 for no minimum.')}>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={t('Première commande', 'First order')}><IntInput value={d.firstOrderMinQty} onChange={(v) => set('firstOrderMinQty', v)} /></Field>
            <Field label={t('Commandes suivantes', 'Next orders')}><IntInput value={d.reorderMinQty} onChange={(v) => set('reorderMinQty', v)} /></Field>
            <Field label={t('Maximum par article', 'Maximum per item')} hint={t('20 pour le grand public', '20 for the public')}><IntInput value={d.maxPerLine} onChange={(v) => set('maxPerLine', v)} /></Field>
          </div>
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
            {d.shippingMode === 'CUSTOM' && <Field label={t('Offerte à partir de (après prix vendeur)', 'Free from (after trade price)')}><MoneyInput cents={d.freeShippingFromCents} onChange={(v) => set('freeShippingFromCents', v ?? 0)} /></Field>}
            <Switch checked={d.allowPromoCodes} onChange={(v) => set('allowPromoCodes', v)} label={t('Autoriser les codes promo en plus', 'Allow promo codes on top')} description={t('Désactivé : le prix vendeur ne se cumule pas avec un code promo.', 'Off: the trade price cannot be combined with a promo code.')} />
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

/** Prix vendeur et marge de chaque référence : suit la marge minimale en cours de saisie */
function Margins({ rules }: { rules: ResellerRules }) {
  const { t, L, money } = useI18n();
  const { data } = useQuery({ queryKey: ['admin', 'resellers', 'margins'], queryFn: () => api.get<Margin[]>('/admin/resellers/margins'), retry: false });
  if (!data?.length) return null;
  const priced = data.filter((v) => v.resellerPriceCents != null);
  const unpriced = data.length - priced.length;
  const margin = (v: Margin) => {
    const price = v.resellerPriceCents ?? 0;
    return v.costCents != null && price > 0 ? Math.round(((price - v.costCents) / price) * 100) : null;
  };
  const weak = priced.filter((v) => (margin(v) ?? 100) < rules.minMarginPercent);

  return (
    <Section className="mt-6" title={t('Prix vendeur et marge', 'Trade prices and margin')} description={t('Vue d’ensemble : le prix vendeur se modifie sur la fiche de chaque produit (hors frais).', 'Overview: each trade price is edited on the product page (before fees).')}>
      <motion.p key={`${weak.length}-${unpriced}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={cx('mb-4 flex items-start gap-2 rounded-2xl p-3 text-sm', weak.length ? 'bg-bad/10' : priced.length ? 'bg-ok/10' : 'bg-soft')}>
        {weak.length ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-bad" /> : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok" />}
        <span>
          {!priced.length
            ? t('Aucun prix vendeur renseigné : ouvrez un produit et remplissez « Prix vendeur » à côté du prix client.', 'No trade price set yet: open a product and fill in “Trade price” next to the customer price.')
            : weak.length
              ? t(`${weak.length} référence(s) sous ${rules.minMarginPercent} % de marge au prix vendeur.`, `${weak.length} item(s) below a ${rules.minMarginPercent}% margin at the trade price.`)
              : t(`Toutes les références avec coût de revient restent au-dessus de ${rules.minMarginPercent} % de marge.`, `All items with a cost price stay above a ${rules.minMarginPercent}% margin.`)}
          {unpriced > 0 && priced.length > 0 && <span className="text-muted"> {t(`${unpriced} sans prix vendeur (vendues au prix client).`, `${unpriced} without a trade price (sold at the customer price).`)}</span>}
        </span>
      </motion.p>
      <ul className="grid gap-3 md:grid-cols-2">
        {data.map((v) => {
          const m = margin(v);
          return (
            <li key={v.id} className="min-w-0 rounded-2xl border border-line p-3">
              <Link href={`/admin/produits/${v.productId}`} className="block truncate text-sm font-semibold hover:text-primary">{[...new Set([L(v.productName), L(v.variantName), v.volume].filter(Boolean))].join(' · ')}</Link>
              <div className="mt-2 grid grid-cols-3 gap-1.5 text-center">
                <span className="min-w-0 rounded-xl bg-soft px-1 py-1.5 [container-type:inline-size]">
                  <span className="block text-[clamp(0.55rem,14cqw,0.7rem)] text-muted">{t('Client', 'Customer')}</span>
                  <span className="block whitespace-nowrap text-[clamp(0.65rem,17cqw,0.875rem)] font-semibold">{money(v.priceCents)}</span>
                </span>
                <span className={cx('min-w-0 rounded-xl px-1 py-1.5 [container-type:inline-size]', v.resellerPriceCents != null ? 'bg-primary/10' : 'bg-soft')}>
                  <span className="block text-[clamp(0.55rem,14cqw,0.7rem)] text-muted">{t('Vendeur', 'Trade')}</span>
                  <span className={cx('block whitespace-nowrap text-[clamp(0.65rem,17cqw,0.875rem)] font-semibold', v.resellerPriceCents != null && 'text-primary')}>{v.resellerPriceCents != null ? money(v.resellerPriceCents) : '—'}</span>
                </span>
                <span className={cx('min-w-0 rounded-xl px-1 py-1.5 [container-type:inline-size]', m == null ? 'bg-soft' : m < rules.minMarginPercent ? 'bg-bad/12' : 'bg-ok/12')}>
                  <span className="block text-[clamp(0.55rem,14cqw,0.7rem)] text-muted">{t('Marge', 'Margin')}</span>
                  <span className={cx('block whitespace-nowrap text-[clamp(0.65rem,17cqw,0.875rem)] font-semibold', m == null ? 'text-muted' : m < rules.minMarginPercent ? 'text-bad' : 'text-ok')}>{m == null ? '—' : `${m} %`}</span>
                </span>
              </div>
              {v.costCents == null && <p className="mt-1.5 text-[11px] text-muted">{t('Coût de revient non renseigné', 'Cost price not set')}</p>}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
