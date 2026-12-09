'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Globe2, Pencil, Plus, Save, Trash2, Truck } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import type { Localized } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Badge, EmptyState, ErrorState, SkeletonCards } from '@/components/ui/feedback';
import { Field, Input, MoneyInput, SegmentedControl, Switch } from '@/components/ui/form';
import { LocalizedInput } from '@/components/ui/localized-input';
import { Modal, useConfirm } from '@/components/ui/overlay';
import { PageHeader, Tabs } from '@/components/ui/layout-bits';
import { useToast } from '@/components/ui/toast';
import { CountryPicker } from '@/components/admin/country-picker';
import { Info } from '@/components/admin/bits';

interface Rate { id: string; name: Localized; type: 'FLAT' | 'WEIGHT' | 'PRICE'; priceCents: number; minWeightGrams: number | null; maxWeightGrams: number | null; minSubtotalCents: number | null; maxSubtotalCents: number | null; freeAboveCents: number | null; estimate: Localized; isActive: boolean; position: number }
interface Zone { id: string; name: Localized; countries: string[]; isActive: boolean; position: number; rates: Rate[] }
interface Carrier { id: string; name: string; code: string; trackingUrlTemplate: string | null; logoUrl: string | null; isActive: boolean; position: number }

const clean = (l: Localized | null | undefined): Localized => Object.fromEntries(Object.entries(l ?? {}).filter(([, v]) => v?.trim()));
const has = (l: Localized | null | undefined) => Object.values(l ?? {}).some((v) => v?.trim());

export default function ShippingPage() {
  const { t } = useI18n();
  const { can } = useAuth();
  const canZones = can('settings');
  const [tab, setTab] = useState<'zones' | 'carriers'>(canZones ? 'zones' : 'carriers');
  return (
    <>
      <PageHeader title={t('Livraison', 'Shipping')} description={t('Zones desservies, tarifs et transporteurs. Le numéro de suivi saisi à l’expédition devient un lien cliquable pour vos clientes.', 'Delivery zones, rates and carriers. The tracking number entered at dispatch becomes a clickable link for customers.')} />
      <Tabs value={tab} onChange={setTab} tabs={[...(canZones ? [{ key: 'zones' as const, label: t('Zones et tarifs', 'Zones and rates'), icon: Globe2 }] : []), { key: 'carriers' as const, label: t('Transporteurs', 'Carriers'), icon: Truck }]} />
      <div className="mt-5">{tab === 'zones' && canZones ? <ZonesPanel /> : <CarriersPanel />}</div>
    </>
  );
}

// ───────────────────────── Zones ─────────────────────────

function ZonesPanel() {
  const { t, L, money } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [zoneDraft, setZoneDraft] = useState<Partial<Zone> | null>(null);
  const [rateDraft, setRateDraft] = useState<{ zoneId: string; rate: Partial<Rate> } | null>(null);
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['admin', 'shipping-zones'], queryFn: () => api.get<Zone[]>('/admin/shipping/zones') });
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin', 'shipping-zones'] });
  const err = (e: unknown) => toast.error(errorMessage(e));

  const saveZone = useMutation({
    mutationFn: (z: Partial<Zone>) => {
      if (!has(z.name)) throw new Error(t('Le nom est obligatoire', 'Name is required'));
      if (!z.countries?.length) throw new Error(t('Choisissez au moins un pays', 'Pick at least one country'));
      const body = { name: clean(z.name), countries: z.countries, isActive: z.isActive ?? true };
      return z.id ? api.patch(`/admin/shipping/zones/${z.id}`, body) : api.post('/admin/shipping/zones', body);
    },
    onSuccess: () => { toast.success(t('Zone enregistrée', 'Zone saved')); setZoneDraft(null); refresh(); },
    onError: err,
  });
  const toggleZone = useMutation({ mutationFn: (z: Zone) => api.patch(`/admin/shipping/zones/${z.id}`, { name: z.name, countries: z.countries, isActive: !z.isActive }), onSuccess: refresh, onError: err });
  const removeZone = useMutation({ mutationFn: (id: string) => api.del(`/admin/shipping/zones/${id}`), onSuccess: () => { toast.success(t('Zone supprimée', 'Zone deleted')); refresh(); }, onError: err });

  const saveRate = useMutation({
    mutationFn: ({ zoneId, rate: r }: { zoneId: string; rate: Partial<Rate> }) => {
      if (!has(r.name)) throw new Error(t('Le nom du tarif est obligatoire', 'Rate name is required'));
      const type = r.type ?? 'FLAT';
      const body = {
        name: clean(r.name), type, priceCents: r.priceCents ?? 0, isActive: r.isActive ?? true, estimate: clean(r.estimate),
        freeAboveCents: r.freeAboveCents ?? null,
        minWeightGrams: type === 'WEIGHT' ? r.minWeightGrams ?? null : null, maxWeightGrams: type === 'WEIGHT' ? r.maxWeightGrams ?? null : null,
        minSubtotalCents: type === 'PRICE' ? r.minSubtotalCents ?? null : null, maxSubtotalCents: type === 'PRICE' ? r.maxSubtotalCents ?? null : null,
      };
      return r.id ? api.patch(`/admin/shipping/rates/${r.id}`, body) : api.post(`/admin/shipping/zones/${zoneId}/rates`, body);
    },
    onSuccess: () => { toast.success(t('Tarif enregistré', 'Rate saved')); setRateDraft(null); refresh(); },
    onError: err,
  });
  const removeRate = useMutation({ mutationFn: (id: string) => api.del(`/admin/shipping/rates/${id}`), onSuccess: () => { toast.success(t('Tarif supprimé', 'Rate deleted')); refresh(); }, onError: err });
  const toggleRate = useMutation({ mutationFn: (r: Rate) => api.patch(`/admin/shipping/rates/${r.id}`, { name: r.name, priceCents: r.priceCents, isActive: !r.isActive }), onSuccess: refresh, onError: err });

  const rateHint = (r: Rate) => r.type === 'WEIGHT' ? `${r.minWeightGrams ?? 0} – ${r.maxWeightGrams ?? '∞'} g` : r.type === 'PRICE' ? `${money(r.minSubtotalCents ?? 0)} – ${r.maxSubtotalCents != null ? money(r.maxSubtotalCents) : '∞'}` : t('Tarif unique', 'Flat rate');

  return (
    <div className="space-y-4">
      <div className="flex justify-end"><Button icon={Plus} onClick={() => setZoneDraft({ name: {}, countries: ['FR'], isActive: true })}>{t('Nouvelle zone', 'New zone')}</Button></div>
      {isError ? <ErrorState onRetry={() => refetch()} /> : isLoading ? <SkeletonCards count={2} className="!grid-cols-1" /> : !data?.length ? (
        <div className="card"><EmptyState icon={Globe2} title={t('Aucune zone de livraison', 'No delivery zone')} text={t('Créez une zone (ex. France métropolitaine) puis ajoutez ses tarifs.', 'Create a zone (e.g. mainland France), then add its rates.')} /></div>
      ) : data.map((z, i) => (
        <motion.section key={z.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} className={cx('card overflow-hidden', !z.isActive && 'opacity-70')}>
          <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line p-4">
            <div className="min-w-0">
              <h3 className="font-display text-lg">{L(z.name)}</h3>
              <p className="mt-0.5 text-xs text-muted">{z.countries.join(' · ')}</p>
            </div>
            <div className="flex items-center gap-1">
              <Switch checked={z.isActive} onChange={() => toggleZone.mutate(z)} />
              <Button variant="ghost" size="icon" aria-label="edit" onClick={() => setZoneDraft(z)}><Pencil className="h-4 w-4" /></Button>
              <Button variant="ghost" size="icon" aria-label="delete" className="text-bad" onClick={async () => { if (await confirm({ title: t('Supprimer cette zone et ses tarifs ?', 'Delete this zone and its rates?'), danger: true })) removeZone.mutate(z.id); }}><Trash2 className="h-4 w-4" /></Button>
            </div>
          </header>
          <div className="divide-y divide-line">
            {z.rates.map((r) => (
              <div key={r.id} className={cx('flex flex-wrap items-center gap-3 px-4 py-3', !r.isActive && 'opacity-60')}>
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{L(r.name)}</p>
                  <p className="text-xs text-muted">{rateHint(r)}{L(r.estimate) ? ` · ${L(r.estimate)}` : ''}{r.freeAboveCents != null ? ` · ${t('offerte dès', 'free from')} ${money(r.freeAboveCents)}` : ''}</p>
                </div>
                <Badge tone="primary">{r.priceCents ? money(r.priceCents) : t('Gratuit', 'Free')}</Badge>
                <div className="flex items-center gap-1">
                  <Switch checked={r.isActive} onChange={() => toggleRate.mutate(r)} />
                  <Button variant="ghost" size="icon" aria-label="edit" onClick={() => setRateDraft({ zoneId: z.id, rate: r })}><Pencil className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="icon" aria-label="delete" className="text-bad" onClick={async () => { if (await confirm({ title: t('Supprimer ce tarif ?', 'Delete this rate?'), danger: true })) removeRate.mutate(r.id); }}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </div>
            ))}
            {!z.rates.length && <p className="px-4 py-5 text-center text-sm text-muted">{t('Aucun tarif : cette zone ne propose pas encore de livraison.', 'No rates: this zone offers no delivery yet.')}</p>}
          </div>
          <div className="border-t border-line p-3"><Button variant="outline" size="sm" icon={Plus} onClick={() => setRateDraft({ zoneId: z.id, rate: { name: {}, type: 'FLAT', priceCents: 0, isActive: true, estimate: {} } })}>{t('Ajouter un tarif', 'Add a rate')}</Button></div>
        </motion.section>
      ))}

      <Modal open={!!zoneDraft} onClose={() => setZoneDraft(null)} title={zoneDraft?.id ? t('Modifier la zone', 'Edit zone') : t('Nouvelle zone', 'New zone')}
        footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setZoneDraft(null)}>{t('Annuler', 'Cancel')}</Button><Button icon={Save} loading={saveZone.isPending} onClick={() => zoneDraft && saveZone.mutate(zoneDraft)}>{t('Enregistrer', 'Save')}</Button></div>}>
        {zoneDraft && (
          <div className="space-y-4">
            <LocalizedInput label={t('Nom de la zone', 'Zone name')} required value={zoneDraft.name} onChange={(v) => setZoneDraft({ ...zoneDraft, name: v })} />
            <Field label={t('Pays desservis', 'Countries served')}><CountryPicker value={zoneDraft.countries ?? []} onChange={(v) => setZoneDraft({ ...zoneDraft, countries: v })} /></Field>
            <Switch checked={zoneDraft.isActive ?? true} onChange={(v) => setZoneDraft({ ...zoneDraft, isActive: v })} label={t('Zone active', 'Zone enabled')} />
          </div>
        )}
      </Modal>

      <Modal open={!!rateDraft} onClose={() => setRateDraft(null)} title={rateDraft?.rate.id ? t('Modifier le tarif', 'Edit rate') : t('Nouveau tarif', 'New rate')}
        footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setRateDraft(null)}>{t('Annuler', 'Cancel')}</Button><Button icon={Save} loading={saveRate.isPending} onClick={() => rateDraft && saveRate.mutate(rateDraft)}>{t('Enregistrer', 'Save')}</Button></div>}>
        {rateDraft && (() => {
          const r = rateDraft.rate;
          const set = (p: Partial<Rate>) => setRateDraft({ ...rateDraft, rate: { ...r, ...p } });
          return (
            <div className="space-y-4">
              <LocalizedInput label={t('Nom affiché', 'Display name')} required value={r.name} onChange={(v) => set({ name: v })} placeholder="Colissimo" />
              <Field label={t('Calcul du tarif', 'Rate basis')}>
                <SegmentedControl value={r.type ?? 'FLAT'} onChange={(v) => set({ type: v })} options={[{ value: 'FLAT', label: t('Fixe', 'Flat') }, { value: 'WEIGHT', label: t('Au poids', 'By weight') }, { value: 'PRICE', label: t('Au panier', 'By cart total') }]} />
              </Field>
              {r.type === 'WEIGHT' && (
                <div className="grid grid-cols-2 gap-3">
                  <Field label={t('Poids min (g)', 'Min weight (g)')}><Input type="number" min={0} value={r.minWeightGrams ?? ''} onChange={(e) => set({ minWeightGrams: e.target.value === '' ? null : Number(e.target.value) })} /></Field>
                  <Field label={t('Poids max (g)', 'Max weight (g)')}><Input type="number" min={0} value={r.maxWeightGrams ?? ''} onChange={(e) => set({ maxWeightGrams: e.target.value === '' ? null : Number(e.target.value) })} /></Field>
                </div>
              )}
              {r.type === 'PRICE' && (
                <div className="grid grid-cols-2 gap-3">
                  <Field label={t('Panier min', 'Min cart')}><MoneyInput cents={r.minSubtotalCents} onChange={(v) => set({ minSubtotalCents: v })} /></Field>
                  <Field label={t('Panier max', 'Max cart')}><MoneyInput cents={r.maxSubtotalCents} onChange={(v) => set({ maxSubtotalCents: v })} /></Field>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <Field label={t('Prix', 'Price')}><MoneyInput cents={r.priceCents} onChange={(v) => set({ priceCents: v ?? 0 })} /></Field>
                <Field label={t('Offert dès', 'Free from')} hint={t('Facultatif', 'Optional')}><MoneyInput cents={r.freeAboveCents} onChange={(v) => set({ freeAboveCents: v })} /></Field>
              </div>
              <LocalizedInput label={t('Délai affiché', 'Delivery estimate')} value={r.estimate} onChange={(v) => set({ estimate: v })} placeholder={t('2 à 4 jours ouvrés', '2–4 working days')} />
              <Switch checked={r.isActive ?? true} onChange={(v) => set({ isActive: v })} label={t('Tarif actif', 'Rate enabled')} />
            </div>
          );
        })()}
      </Modal>
    </div>
  );
}

// ───────────────────────── Transporteurs ─────────────────────────

function CarriersPanel() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [draft, setDraft] = useState<Partial<Carrier> | null>(null);
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['admin', 'carriers'], queryFn: () => api.get<Carrier[]>('/admin/carriers') });
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin', 'carriers'] });
  const err = (e: unknown) => toast.error(errorMessage(e));
  const save = useMutation({
    mutationFn: (c: Partial<Carrier>) => {
      if (!c.name?.trim()) throw new Error(t('Le nom est obligatoire', 'Name is required'));
      const tpl = c.trackingUrlTemplate?.trim() || null;
      if (tpl && !tpl.includes('{number}')) throw new Error(t('Le lien de suivi doit contenir {number}', 'The tracking link must contain {number}'));
      const body = { name: c.name.trim(), trackingUrlTemplate: tpl, logoUrl: c.logoUrl?.trim() || null, isActive: c.isActive ?? true };
      return c.id ? api.patch(`/admin/carriers/${c.id}`, body) : api.post('/admin/carriers', body);
    },
    onSuccess: () => { toast.success(t('Transporteur enregistré', 'Carrier saved')); setDraft(null); refresh(); },
    onError: err,
  });
  const toggle = useMutation({ mutationFn: (c: Carrier) => api.patch(`/admin/carriers/${c.id}`, { name: c.name, isActive: !c.isActive }), onSuccess: refresh, onError: err });
  const remove = useMutation({ mutationFn: (id: string) => api.del(`/admin/carriers/${id}`), onSuccess: () => { toast.success(t('Transporteur supprimé', 'Carrier deleted')); refresh(); }, onError: err });
  const preview = (c: Partial<Carrier>) => c.trackingUrlTemplate?.replace('{number}', '6A12345678901');

  return (
    <div className="space-y-4">
      <div className="flex justify-end"><Button icon={Plus} onClick={() => setDraft({ name: '', trackingUrlTemplate: '', isActive: true })}>{t('Nouveau transporteur', 'New carrier')}</Button></div>
      {isError ? <ErrorState onRetry={() => refetch()} /> : isLoading ? <SkeletonCards count={3} /> : !data?.length ? (
        <div className="card"><EmptyState icon={Truck} title={t('Aucun transporteur', 'No carriers')} text={t('Ajoutez La Poste, Mondial Relay, Chronopost… avec leur lien de suivi.', 'Add your carriers with their tracking link.')} /></div>
      ) : (
        <div className="grid gap-2.5 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
          {data.map((c, i) => (
            <motion.div key={c.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 10) * 0.04 }} whileHover={{ y: -3 }} className={cx('card flex flex-col gap-2 p-3 sm:gap-3 sm:p-5', !c.isActive && 'opacity-60')}>
              <div className="flex items-center gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-xl bg-primary/10 text-primary sm:h-11 sm:w-11 sm:rounded-2xl">{/* eslint-disable-next-line @next/next/no-img-element */}{c.logoUrl ? <img src={c.logoUrl} alt="" className="h-full w-full object-contain" /> : <Truck className="h-5 w-5" />}</span>
                <div className="min-w-0 flex-1"><h3 className="truncate font-medium">{c.name}</h3><p className="text-xs text-muted">{c.code}</p></div>
                <Switch checked={c.isActive} onChange={() => toggle.mutate(c)} />
              </div>
              <Info label={t('Lien de suivi', 'Tracking link')}><span className="break-all text-xs">{c.trackingUrlTemplate ?? t('Saisi à chaque expédition', 'Entered at each dispatch')}</span></Info>
              <div className="mt-auto flex justify-end gap-1">
                <Button variant="outline" size="sm" icon={Pencil} onClick={() => setDraft(c)}>{t('Modifier', 'Edit')}</Button>
                <Button variant="ghost" size="icon" aria-label="delete" className="text-bad" onClick={async () => { if (await confirm({ title: t('Supprimer ce transporteur ?', 'Delete this carrier?'), danger: true })) remove.mutate(c.id); }}><Trash2 className="h-4 w-4" /></Button>
              </div>
            </motion.div>
          ))}
        </div>
      )}
      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? t('Modifier le transporteur', 'Edit carrier') : t('Nouveau transporteur', 'New carrier')}
        footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setDraft(null)}>{t('Annuler', 'Cancel')}</Button><Button icon={Save} loading={save.isPending} onClick={() => draft && save.mutate(draft)}>{t('Enregistrer', 'Save')}</Button></div>}>
        {draft && (
          <div className="space-y-4">
            <Field label={t('Nom', 'Name')} required><Input value={draft.name ?? ''} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Colissimo" /></Field>
            <Field label={t('Modèle de lien de suivi', 'Tracking link template')} hint={t('Mettez {number} à la place du numéro. Laissez vide pour saisir le lien à chaque envoi.', 'Put {number} where the tracking number goes. Leave empty to enter the link at each dispatch.')}>
              <Input value={draft.trackingUrlTemplate ?? ''} onChange={(e) => setDraft({ ...draft, trackingUrlTemplate: e.target.value })} placeholder="https://www.laposte.fr/outils/suivre-vos-envois?code={number}" />
            </Field>
            {preview(draft) && <p className="break-all rounded-xl bg-soft p-3 text-xs text-muted"><span className="font-medium text-ink">{t('Aperçu', 'Preview')} : </span>{preview(draft)}</p>}
            <Field label={t('Logo (adresse de l’image)', 'Logo (image URL)')}><Input value={draft.logoUrl ?? ''} onChange={(e) => setDraft({ ...draft, logoUrl: e.target.value })} placeholder="https://…" /></Field>
            <Switch checked={draft.isActive ?? true} onChange={(v) => setDraft({ ...draft, isActive: v })} label={t('Proposé à l’expédition', 'Offered at dispatch')} />
          </div>
        )}
      </Modal>
    </div>
  );
}
