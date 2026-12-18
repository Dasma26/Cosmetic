'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Pencil, Plus, RotateCcw, Save, Sparkles, Trash2, X } from 'lucide-react';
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
  const setTier = (i: number, patch: Partial<ResellerTier>) => setD((p) => ({ ...p, tiers: p.tiers.map((tr, n) => (n === i ? { ...tr, ...patch } : tr)) }));
  const addTier = () => setD((p) => ({ ...p, tiers: [...p.tiers, { id: `t${Date.now().toString(36)}${p.tiers.length}`, name: { fr: '', en: '' }, minQty: NaN, percent: NaN }] }));
  const setAdvantage = (i: number, patch: Partial<ResellerAdvantage>) => setD((p) => ({ ...p, advantages: p.advantages.map((a, n) => (n === i ? { ...a, ...patch } : a)) }));
  const done = () => {
    qc.invalidateQueries({ queryKey: ['admin', 'settings'] });
    qc.invalidateQueries({ queryKey: ['reseller'] });
    qc.invalidateQueries({ queryKey: ['site-config'] });
  };

  const save = async () => {
    const tiers = d.tiers.map((tr) => ({ ...tr, name: { fr: (tr.name.fr ?? '').trim(), en: (tr.name.en ?? '').trim() || (tr.name.fr ?? '').trim() } }));
    if (tiers.some((tr) => !tr.name.fr)) throw new Error(t('Chaque palier doit avoir un nom', 'Every tier needs a name'));
    if (tiers.some((tr) => Number.isNaN(tr.minQty) || tr.minQty < 1)) throw new Error(t('Chaque palier doit avoir une quantité (au moins 1 article)', 'Every tier needs a quantity (at least 1 item)'));
    if (tiers.some((tr) => Number.isNaN(tr.percent) || tr.percent < 1 || tr.percent > 90)) throw new Error(t('Chaque palier doit avoir une remise entre 1 et 90 %', 'Every tier needs a discount between 1 and 90%'));
    await api.patch('/admin/settings/reseller', { ...d, tiers: sortTiers(tiers) });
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
      <PageHeader back={{ href: '/admin/revendeurs', label: t('Revendeurs', 'Resellers') }} title={t('Règles revendeurs', 'Reseller rules')} description={t('Minimums de commande, livraison et avantages. Les prix vendeur se modifient en bas de cette page ou sur chaque fiche produit. Tout changement s’applique tout de suite.', 'Order minimums, shipping and benefits. Trade prices are edited at the bottom of this page or on each product. Changes apply immediately.')} />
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

        <Section
          title={t('Paliers de remise', 'Discount tiers')}
          description={t('Remise supplémentaire (en %) appliquée au total au prix vendeur, selon le nombre d’articles de la commande. Nom, quantité et taux sont à vous : aucun palier n’existe tant que vous n’en ajoutez pas.', 'Extra discount (in %) applied to the order total at trade prices, based on the number of items. Name, quantity and rate are yours to set: there are no tiers until you add one.')}
          actions={editing && d.tiers.length < 6 ? <Button size="sm" variant="outline" icon={Plus} onClick={addTier}>{t('Ajouter un palier', 'Add a tier')}</Button> : undefined}
        >
          {d.tiers.length === 0 ? (
            <p className="rounded-2xl bg-soft p-4 text-sm text-muted">{t('Aucun palier : seul le prix vendeur s’applique, quelle que soit la quantité. Cliquez sur « Modifier » puis « Ajouter un palier » pour récompenser les grosses commandes.', 'No tiers: only the trade price applies, whatever the quantity. Click “Edit” then “Add a tier” to reward larger orders.')}</p>
          ) : (
            <ul className="space-y-3">
              {d.tiers.map((tr, i) => {
                const lower = d.tiers.filter((o, n) => n !== i && o.minQty < tr.minQty);
                const weakRise = !Number.isNaN(tr.percent) && lower.some((o) => o.percent >= tr.percent);
                const sameQty = d.tiers.some((o, n) => n !== i && o.minQty === tr.minQty && !Number.isNaN(tr.minQty));
                return (
                  <li key={tr.id} className="space-y-3 rounded-2xl border border-line p-3">
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <span className="label">{t('Nom du palier', 'Tier name')}</span>
                        {localized(tr.name, (name) => setTier(i, { name }))}
                      </div>
                      <Button variant="ghost" size="icon" icon={Trash2} onClick={() => set('tiers', d.tiers.filter((_, n) => n !== i))} aria-label={t('Supprimer le palier', 'Delete tier')} />
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label={t('À partir de (articles)', 'From (items)')} error={sameQty ? t('Deux paliers à la même quantité', 'Two tiers at the same quantity') : undefined}><IntInput value={tr.minQty} onChange={(v) => setTier(i, { minQty: v })} /></Field>
                      <Field label={t('Remise supplémentaire', 'Extra discount')} error={weakRise ? t('Doit dépasser celle du palier précédent', 'Must exceed the previous tier’s discount') : undefined}><IntInput value={tr.percent} onChange={(v) => setTier(i, { percent: v })} suffix="%" /></Field>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {d.tiers.length > 0 && <p className="mt-3 text-xs text-muted">{t('Exemple : avec un taux de 5 %, une commande à 1 000 € au prix vendeur passe à 950 €. Le palier ne s’applique qu’une fois le minimum de commande atteint.', 'Example: at a 5% rate, an order of €1,000 at trade prices becomes €950. A tier only applies once the minimum order is reached.')}</p>}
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

/** Prix vendeur et marge de chaque référence : modifiables ici (bouton « Modifier »), la marge suit la saisie */
function Margins({ rules }: { rules: ResellerRules }) {
  const { t, L, money } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['admin', 'resellers', 'margins'], queryFn: () => api.get<Margin[]>('/admin/resellers/margins'), retry: false });
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  /** Brouillon par référence : seules les valeurs saisies pendant la modification */
  const [draft, setDraft] = useState<Record<string, { price: number | null; cost: number | null }>>({});
  /** Remplissage en une fois : remise sur le prix client, ou marge visée sur le coût de revient */
  const [bulk, setBulk] = useState<{ mode: 'discount' | 'margin'; percent: number; onlyEmpty: boolean; rounding: 'none' | '10' | '90' }>({ mode: 'discount', percent: 30, onlyEmpty: true, rounding: '90' });
  if (!data?.length) return null;

  const priceOf = (v: Margin) => (editing && draft[v.id] ? draft[v.id].price : v.resellerPriceCents);
  const costOf = (v: Margin) => (editing && draft[v.id] ? draft[v.id].cost : v.costCents);
  const margin = (v: Margin) => {
    const price = priceOf(v) ?? 0;
    const cost = costOf(v);
    return cost != null && price > 0 ? Math.round(((price - cost) / price) * 100) : null;
  };
  const priced = data.filter((v) => priceOf(v) != null);
  const unpriced = data.length - priced.length;
  const weak = priced.filter((v) => (margin(v) ?? 100) < rules.minMarginPercent);
  const invalid = (v: Margin) => {
    const p = priceOf(v);
    return p != null && p >= v.priceCents;
  };
  const anyInvalid = data.some(invalid);
  // Au palier le plus élevé, la remise s'ajoute au prix vendeur : on prévient si la marge passe sous le minimum
  const topTier = sortTiers(rules.tiers).slice(-1)[0];
  const weakAtTop = topTier
    ? priced.filter((v) => {
        const cost = costOf(v);
        const price = priceOf(v);
        if (cost == null || price == null || price <= 0) return false;
        const final = price * (1 - topTier.percent / 100);
        return Math.round(((final - cost) / final) * 100) < rules.minMarginPercent && (margin(v) ?? 100) >= rules.minMarginPercent;
      }).length
    : 0;

  const start = () => {
    setDraft(Object.fromEntries(data.map((v) => [v.id, { price: v.resellerPriceCents, cost: v.costCents }])));
    setEditing(true);
  };
  const cancel = () => {
    setDraft({});
    setEditing(false);
  };
  const patch = (id: string, p: Partial<{ price: number | null; cost: number | null }>) => setDraft((d) => ({ ...d, [id]: { ...d[id], ...p } }));

  /** Arrondi du prix calculé (en centimes) : au centime, à 0,10 € ou terminé en ,90 */
  const roundPrice = (raw: number) => {
    if (bulk.rounding === '10') return Math.round(raw / 10) * 10;
    if (bulk.rounding === '90') return Math.max(0, Math.round((raw - 90) / 100)) * 100 + 90;
    return Math.round(raw);
  };
  const bulkValid = !Number.isNaN(bulk.percent) && bulk.percent >= 1 && bulk.percent <= (bulk.mode === 'margin' ? 90 : 95);
  const applyBulk = () => {
    if (!bulkValid) return;
    let applied = 0;
    let skipped = 0;
    const next = { ...draft };
    for (const v of data) {
      const cur = next[v.id] ?? { price: v.resellerPriceCents, cost: v.costCents };
      if (bulk.onlyEmpty && cur.price != null) continue;
      let raw: number | null = null;
      if (bulk.mode === 'discount') raw = v.priceCents * (1 - bulk.percent / 100);
      else if (cur.cost != null && cur.cost > 0) raw = cur.cost / (1 - bulk.percent / 100);
      const price = raw == null ? null : roundPrice(raw);
      if (price == null || price < 1 || price >= v.priceCents) {
        skipped++;
        continue;
      }
      next[v.id] = { ...cur, price };
      applied++;
    }
    if (!applied) {
      toast.error(bulk.mode === 'margin' && skipped ? t('Aucun prix calculé : renseignez d’abord le coût de revient des références', 'No price calculated: set the cost price of the items first') : t('Aucun prix calculé : toutes les références ont déjà un prix vendeur', 'No price calculated: every item already has a trade price'));
      return;
    }
    setDraft(next);
    toast.success(t(`${applied} prix vendeur calculé(s)${skipped ? ` · ${skipped} ignoré(s)` : ''} : vérifiez puis enregistrez`, `${applied} trade price(s) calculated${skipped ? ` · ${skipped} skipped` : ''}: check, then save`));
  };

  const save = async () => {
    const items = data
      .filter((v) => draft[v.id] && (draft[v.id].price !== v.resellerPriceCents || draft[v.id].cost !== v.costCents))
      .map((v) => ({ id: v.id, resellerPriceCents: draft[v.id].price, costCents: draft[v.id].cost }));
    if (!items.length) return cancel();
    setSaving(true);
    try {
      await api.patch('/admin/resellers/margins', { items });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['admin', 'resellers', 'margins'] }),
        qc.invalidateQueries({ queryKey: ['admin', 'products'] }),
        qc.invalidateQueries({ queryKey: ['reseller'] }),
        qc.invalidateQueries({ queryKey: ['site-config'] }),
      ]);
      setDraft({});
      setEditing(false);
      toast.success(t(`${items.length} référence(s) mise(s) à jour`, `${items.length} item(s) updated`));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Section
      className="mt-6"
      title={t('Prix vendeur et marge', 'Trade prices and margin')}
      description={t('Vue d’ensemble : cliquez sur « Modifier » pour changer le prix vendeur et le coût de revient de chaque référence (hors frais).', 'Overview: click “Edit” to change the trade price and cost price of each item (before fees).')}
      actions={
        editing ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" size="sm" icon={X} onClick={cancel} disabled={saving}>{t('Annuler', 'Cancel')}</Button>
            <Button size="sm" icon={Save} loading={saving} disabled={anyInvalid} onClick={save}>{t('Enregistrer', 'Save')}</Button>
          </div>
        ) : (
          <Button size="sm" icon={Pencil} onClick={start}>{t('Modifier', 'Edit')}</Button>
        )
      }
    >
      {editing && (
        <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="mb-4 space-y-3 rounded-2xl border border-primary/30 bg-primary/5 p-4">
          <p className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="h-4 w-4 text-primary" />{t('Remplir tous les prix vendeur d’un coup', 'Fill in every trade price at once')}</p>
          <SegmentedControl
            value={bulk.mode}
            onChange={(mode) => setBulk((b) => ({ ...b, mode, percent: mode === 'margin' ? 50 : 30 }))}
            options={[
              { value: 'discount', label: t('Remise sur le prix client', 'Discount on customer price') },
              { value: 'margin', label: t('Marge visée', 'Target margin') },
            ]}
          />
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={bulk.mode === 'margin' ? t('Marge visée', 'Target margin') : t('Remise', 'Discount')} hint={bulk.mode === 'margin' ? t('Calculée sur le coût de revient', 'Based on the cost price') : t('Exemple : 30 % → 17,90 € devient environ 12,53 €', 'Example: 30% → €17.90 becomes about €12.53')}>
              <IntInput value={bulk.percent} onChange={(percent) => setBulk((b) => ({ ...b, percent }))} suffix="%" />
            </Field>
            <Field label={t('Arrondi', 'Rounding')}>
              <Select value={bulk.rounding} onChange={(e) => setBulk((b) => ({ ...b, rounding: e.target.value as 'none' | '10' | '90' }))}>
                <option value="90">{t('Terminé en ,90 €', 'Ending in .90')}</option>
                <option value="10">{t('À 0,10 € près', 'Nearest 0.10')}</option>
                <option value="none">{t('Au centime', 'To the cent')}</option>
              </Select>
            </Field>
            <div className="flex items-end">
              <Button className="w-full" variant="outline" icon={Sparkles} disabled={!bulkValid} onClick={applyBulk}>{t('Calculer', 'Calculate')}</Button>
            </div>
          </div>
          <Switch checked={bulk.onlyEmpty} onChange={(onlyEmpty) => setBulk((b) => ({ ...b, onlyEmpty }))} label={t('Seulement les références sans prix vendeur', 'Only items without a trade price')} description={t('Désactivé : les prix vendeur déjà saisis sont remplacés. Rien n’est enregistré avant « Enregistrer ».', 'Off: existing trade prices are replaced. Nothing is saved until you press “Save”.')} />
          {bulk.mode === 'margin' && <p className="text-xs text-muted">{t('Les références sans coût de revient sont ignorées : saisissez-le sur chaque carte.', 'Items without a cost price are skipped: enter it on each card.')}</p>}
        </motion.div>
      )}
      <motion.p key={`${weak.length}-${unpriced}-${editing}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={cx('mb-4 flex items-start gap-2 rounded-2xl p-3 text-sm', weak.length ? 'bg-bad/10' : priced.length ? 'bg-ok/10' : 'bg-soft')}>
        {weak.length ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-bad" /> : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok" />}
        <span>
          {!priced.length
            ? t('Aucun prix vendeur renseigné : cliquez sur « Modifier » et remplissez le champ « Vendeur » de chaque référence (ou ouvrez la fiche du produit).', 'No trade price set yet: click “Edit” and fill in the “Trade” field of each item (or open the product page).')
            : weak.length
              ? t(`${weak.length} référence(s) sous ${rules.minMarginPercent} % de marge au prix vendeur.`, `${weak.length} item(s) below a ${rules.minMarginPercent}% margin at the trade price.`)
              : t(`Toutes les références avec coût de revient restent au-dessus de ${rules.minMarginPercent} % de marge.`, `All items with a cost price stay above a ${rules.minMarginPercent}% margin.`)}
          {unpriced > 0 && priced.length > 0 && <span className="text-muted"> {t(`${unpriced} sans prix vendeur (vendues au prix client).`, `${unpriced} without a trade price (sold at the customer price).`)}</span>}
        </span>
      </motion.p>
      {topTier && weakAtTop > 0 && (
        <p className="mb-4 flex items-start gap-2 rounded-2xl bg-warn/10 p-3 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warn" />
          <span>{t(`Au palier « ${L(topTier.name)} » (+${topTier.percent} %), ${weakAtTop} référence(s) passent sous ${rules.minMarginPercent} % de marge.`, `At the “${L(topTier.name)}” tier (+${topTier.percent}%), ${weakAtTop} item(s) fall below a ${rules.minMarginPercent}% margin.`)}</span>
        </p>
      )}
      <ul className="grid gap-3 md:grid-cols-2">
        {data.map((v) => {
          const m = margin(v);
          const price = priceOf(v);
          const bad = editing && invalid(v);
          const discount = price != null && price > 0 && price < v.priceCents ? Math.round((1 - price / v.priceCents) * 100) : null;
          return (
            <li key={v.id} className={cx('min-w-0 rounded-2xl border p-3 transition-colors', editing ? 'border-primary/40' : 'border-line')}>
              <Link href={`/admin/produits/${v.productId}`} className="block truncate text-sm font-semibold hover:text-primary">{[...new Set([L(v.productName), L(v.variantName), v.volume].filter(Boolean))].join(' · ')}</Link>
              <div className="mt-2 grid grid-cols-3 gap-1.5 text-center">
                <span className="min-w-0 rounded-xl bg-soft px-1 py-1.5 [container-type:inline-size]">
                  <span className="block text-[clamp(0.55rem,14cqw,0.7rem)] text-muted">{t('Client', 'Customer')}</span>
                  <span className="block whitespace-nowrap text-[clamp(0.65rem,17cqw,0.875rem)] font-semibold">{money(v.priceCents)}</span>
                </span>
                <span className={cx('min-w-0 rounded-xl px-1 py-1.5 [container-type:inline-size]', price != null ? 'bg-primary/10' : 'bg-soft')}>
                  <span className="block text-[clamp(0.55rem,14cqw,0.7rem)] text-muted">{t('Vendeur', 'Trade')}</span>
                  <span className={cx('block whitespace-nowrap text-[clamp(0.65rem,17cqw,0.875rem)] font-semibold', price != null && 'text-primary')}>{price != null ? money(price) : '—'}</span>
                </span>
                <span className={cx('min-w-0 rounded-xl px-1 py-1.5 [container-type:inline-size]', m == null ? 'bg-soft' : m < rules.minMarginPercent ? 'bg-bad/12' : 'bg-ok/12')}>
                  {/* Sans coût de revient, la marge est inconnue : on montre la remise accordée par rapport au prix client */}
                  <span className="block text-[clamp(0.55rem,14cqw,0.7rem)] text-muted">{m == null && discount != null ? t('Remise', 'Discount') : t('Marge', 'Margin')}</span>
                  <span className={cx('block whitespace-nowrap text-[clamp(0.65rem,17cqw,0.875rem)] font-semibold', m == null ? 'text-muted' : m < rules.minMarginPercent ? 'text-bad' : 'text-ok')}>{m != null ? `${m} %` : discount != null ? `− ${discount} %` : '—'}</span>
                </span>
              </div>
              {editing && draft[v.id] && (
                <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="mt-3 grid gap-2 sm:grid-cols-2">
                  <Field label={t('Prix vendeur', 'Trade price')} error={bad ? t('Doit être inférieur au prix client', 'Must be lower than the customer price') : undefined}>
                    <MoneyInput cents={draft[v.id].price} onChange={(c) => patch(v.id, { price: c })} placeholder={t('ex. 11,00', 'e.g. 11.00')} />
                  </Field>
                  <Field label={t('Coût de revient', 'Cost price')} hint={costOf(v) == null ? t('Renseignez-le pour voir la marge', 'Fill it in to see the margin') : undefined}>
                    <MoneyInput cents={draft[v.id].cost} onChange={(c) => patch(v.id, { cost: c })} placeholder={t('ex. 5,00', 'e.g. 5.00')} />
                  </Field>
                </motion.div>
              )}
              {!editing && v.costCents == null && <p className="mt-1.5 text-[11px] text-muted">{t('Coût de revient non renseigné', 'Cost price not set')}</p>}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
