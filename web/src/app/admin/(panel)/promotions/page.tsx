'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Copy, Pencil, Percent, Plus, Tag, Trash2, Truck } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { cx } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import type { Localized, Paged } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Badge, EmptyState, ErrorState, SkeletonCards } from '@/components/ui/feedback';
import { Checkbox, Field, Input, MoneyInput, SegmentedControl, Switch } from '@/components/ui/form';
import { PageHeader, Pagination, Tabs } from '@/components/ui/layout-bits';
import { LocalizedInput } from '@/components/ui/localized-input';
import { Modal, useConfirm } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';

type PType = 'PERCENT' | 'AMOUNT' | 'FREE_SHIPPING';
interface Promo {
  id: string;
  code: string;
  type: PType;
  value: number;
  description: Localized | null;
  minSubtotalCents: number;
  startsAt: string | null;
  endsAt: string | null;
  maxUses: number | null;
  maxUsesPerUser: number | null;
  usedCount: number;
  firstOrderOnly: boolean;
  isActive: boolean;
}
interface Draft { id?: string; code: string; type: PType; value: number; description: Localized; minSubtotalCents: number; startsAt: string; endsAt: string; maxUses: string; maxUsesPerUser: string; firstOrderOnly: boolean; isActive: boolean }
const blank = (): Draft => ({ code: '', type: 'PERCENT', value: 10, description: {}, minSubtotalCents: 0, startsAt: '', endsAt: '', maxUses: '', maxUsesPerUser: '1', firstOrderOnly: false, isActive: true });
const toLocal = (iso: string | null) => (iso ? iso.slice(0, 16) : '');
const randomCode = () => `DASMA${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

export default function PromotionsPage() {
  const { t, money, date } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const { can } = useAuth();
  const [tab, setTab] = useState<'all' | 'active' | 'expired'>('all');
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState<Draft | null>(null);
  const params = { page, pageSize: 12, status: tab === 'all' ? undefined : tab };
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['admin', 'promos', params], queryFn: () => api.get<Paged<Promo>>('/admin/promo-codes', params), placeholderData: (p) => p });
  const done = () => qc.invalidateQueries({ queryKey: ['admin', 'promos'] });
  const err = (e: unknown) => toast.error(errorMessage(e));

  const save = useMutation({
    mutationFn: (d: Draft) => {
      const body = {
        code: d.code.trim().toUpperCase(), type: d.type, value: d.type === 'FREE_SHIPPING' ? 0 : d.value,
        description: Object.fromEntries(Object.entries(d.description).filter(([, v]) => v?.trim())),
        minSubtotalCents: d.minSubtotalCents,
        startsAt: d.startsAt ? new Date(d.startsAt).toISOString() : null,
        endsAt: d.endsAt ? new Date(d.endsAt).toISOString() : null,
        maxUses: d.maxUses ? Number(d.maxUses) : null,
        maxUsesPerUser: d.maxUsesPerUser ? Number(d.maxUsesPerUser) : null,
        firstOrderOnly: d.firstOrderOnly, isActive: d.isActive,
      };
      return d.id ? api.patch(`/admin/promo-codes/${d.id}`, body) : api.post('/admin/promo-codes', body);
    },
    onSuccess: () => { toast.success(t('Code enregistré', 'Code saved')); setDraft(null); done(); },
    onError: err,
  });
  const toggle = useMutation({ mutationFn: (p: Promo) => api.patch(`/admin/promo-codes/${p.id}`, { code: p.code, type: p.type, isActive: !p.isActive }), onSuccess: done, onError: err });
  const remove = useMutation({ mutationFn: (id: string) => api.del<{ deactivated?: boolean }>(`/admin/promo-codes/${id}`), onSuccess: (r) => { toast.success(r.deactivated ? t('Code désactivé (déjà utilisé)', 'Code deactivated (already used)') : t('Code supprimé', 'Code deleted')); done(); }, onError: err });

  const summary = (p: Promo) => (p.type === 'PERCENT' ? `−${p.value} %` : p.type === 'AMOUNT' ? `−${money(p.value)}` : t('Livraison offerte', 'Free shipping'));
  const expired = (p: Promo) => !!p.endsAt && new Date(p.endsAt) < new Date();
  const set = (patch: Partial<Draft>) => draft && setDraft({ ...draft, ...patch });

  return (
    <>
      <PageHeader title={t('Codes promo', 'Promo codes')} description={t('Remises en %, en euros ou livraison offerte, avec limites et dates.', 'Percent or amount discounts, or free shipping, with limits and dates.')} actions={can('marketing') && <Button icon={Plus} onClick={() => setDraft({ ...blank(), code: randomCode() })}>{t('Nouveau code', 'New code')}</Button>} />
      <Tabs value={tab} onChange={(k) => { setTab(k); setPage(1); }} tabs={[{ key: 'all', label: t('Tous', 'All') }, { key: 'active', label: t('Actifs', 'Active') }, { key: 'expired', label: t('Expirés', 'Expired') }]} />
      <div className="mt-5">
        {isError ? <ErrorState onRetry={() => refetch()} /> : isLoading ? <SkeletonCards count={3} /> : !data?.items.length ? (
          <div className="card"><EmptyState icon={Tag} title={t('Aucun code promo', 'No promo codes')} text={t('Ex. : BIENVENUE10 pour une première commande.', 'E.g. WELCOME10 for a first order.')} /></div>
        ) : (
          <>
            <div className="grid gap-2.5 sm:gap-4 md:grid-cols-2 xl:grid-cols-3">
              {data.items.map((p, i) => (
                <motion.article key={p.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.04 }} className={cx('card relative overflow-hidden p-3.5 sm:p-5', (!p.isActive || expired(p)) && 'opacity-65')}>
                  <span className="absolute -right-3 top-1/2 h-6 w-6 -translate-y-1/2 rounded-full bg-canvas" /><span className="absolute -left-3 top-1/2 h-6 w-6 -translate-y-1/2 rounded-full bg-canvas" />
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <button type="button" className="inline-flex items-center gap-2 font-mono text-base font-bold tracking-wide sm:text-lg" onClick={() => { navigator.clipboard?.writeText(p.code); toast.success(t('Code copié', 'Code copied')); }}>{p.code}<Copy className="h-4 w-4 text-muted" /></button>
                      <p className="mt-0.5 flex items-center gap-1.5 text-xl font-semibold text-primary sm:text-2xl">{p.type === 'FREE_SHIPPING' ? <Truck className="h-6 w-6" /> : <Percent className="h-5 w-5" />}{summary(p)}</p>
                    </div>
                    {expired(p) ? <Badge tone="neutral">{t('Expiré', 'Expired')}</Badge> : p.isActive ? <Badge tone="success" dot>{t('Actif', 'Active')}</Badge> : <Badge tone="neutral">{t('Inactif', 'Inactive')}</Badge>}
                  </div>
                  <ul className="mt-2 space-y-0.5 text-[13px] text-muted sm:mt-3 sm:text-sm">
                    {p.minSubtotalCents > 0 && <li>{t('Dès', 'From')} {money(p.minSubtotalCents)} {t("d'achat", 'spend')}</li>}
                    {p.firstOrderOnly && <li>{t('Première commande uniquement', 'First order only')}</li>}
                    {(p.startsAt || p.endsAt) && <li>{p.startsAt ? date(p.startsAt) : '…'} → {p.endsAt ? date(p.endsAt) : '…'}</li>}
                    <li>{p.usedCount}{p.maxUses ? ` / ${p.maxUses}` : ''} {t('utilisation(s)', 'use(s)')}</li>
                  </ul>
                  {can('marketing') && (
                    <div className="mt-2.5 flex items-center justify-between border-t border-line pt-2 sm:mt-4 sm:pt-3">
                      <Switch checked={p.isActive} onChange={() => toggle.mutate(p)} label={t('Actif', 'Active')} />
                      <div className="flex">
                        <Button size="icon" variant="ghost" icon={Pencil} aria-label={t('Modifier', 'Edit')} onClick={() => setDraft({ id: p.id, code: p.code, type: p.type, value: p.value, description: p.description ?? {}, minSubtotalCents: p.minSubtotalCents, startsAt: toLocal(p.startsAt), endsAt: toLocal(p.endsAt), maxUses: p.maxUses?.toString() ?? '', maxUsesPerUser: p.maxUsesPerUser?.toString() ?? '', firstOrderOnly: p.firstOrderOnly, isActive: p.isActive })} />
                        <Button size="icon" variant="ghost" icon={Trash2} className="text-bad" aria-label={t('Supprimer', 'Delete')} onClick={async () => { if (await confirm({ title: t('Supprimer ce code ?', 'Delete this code?'), danger: true })) remove.mutate(p.id); }} />
                      </div>
                    </div>
                  )}
                </motion.article>
              ))}
            </div>
            <Pagination page={data.page} pageCount={data.pageCount} total={data.total} onPage={setPage} />
          </>
        )}
      </div>

      <Modal open={!!draft} onClose={() => setDraft(null)} size="lg" title={draft?.id ? t('Modifier le code', 'Edit code') : t('Nouveau code promo', 'New promo code')}
        footer={<><Button variant="outline" onClick={() => setDraft(null)}>{t('Annuler', 'Cancel')}</Button><Button loading={save.isPending} disabled={!draft || !/^[A-Za-z0-9_-]{3,32}$/.test(draft.code)} onClick={() => draft && save.mutate(draft)}>{t('Enregistrer', 'Save')}</Button></>}>
        {draft && (
          <div className="space-y-4">
            <Field label={t('Code', 'Code')} hint={t('3 à 32 caractères : lettres, chiffres, - et _', '3 to 32 characters: letters, digits, - and _')} required><Input value={draft.code} onChange={(e) => set({ code: e.target.value.toUpperCase() })} className="font-mono uppercase" disabled={!!draft.id} /></Field>
            <Field label={t('Type de remise', 'Discount type')}><SegmentedControl value={draft.type} onChange={(v) => set({ type: v })} options={[{ value: 'PERCENT', label: '%' }, { value: 'AMOUNT', label: '€' }, { value: 'FREE_SHIPPING', label: t('Livraison', 'Shipping') }]} /></Field>
            {draft.type === 'PERCENT' && <Field label={t('Pourcentage', 'Percentage')}><Input type="number" min={1} max={100} value={draft.value} onChange={(e) => set({ value: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })} /></Field>}
            {draft.type === 'AMOUNT' && <Field label={t('Montant', 'Amount')}><MoneyInput cents={draft.value} onChange={(c) => set({ value: c ?? 0 })} /></Field>}
            <LocalizedInput label={t('Description (interne ou affichée)', 'Description')} value={draft.description} onChange={(v) => set({ description: v })} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("Achat minimum", 'Minimum spend')}><MoneyInput cents={draft.minSubtotalCents} onChange={(c) => set({ minSubtotalCents: c ?? 0 })} /></Field>
              <Field label={t('Limite totale', 'Total limit')} hint={t('Vide = illimité', 'Empty = unlimited')}><Input type="number" min={1} value={draft.maxUses} onChange={(e) => set({ maxUses: e.target.value })} /></Field>
              <Field label={t('Début', 'Starts')}><Input type="datetime-local" value={draft.startsAt} onChange={(e) => set({ startsAt: e.target.value })} /></Field>
              <Field label={t('Fin', 'Ends')}><Input type="datetime-local" value={draft.endsAt} onChange={(e) => set({ endsAt: e.target.value })} /></Field>
              <Field label={t('Utilisations par cliente', 'Uses per customer')}><Input type="number" min={1} value={draft.maxUsesPerUser} onChange={(e) => set({ maxUsesPerUser: e.target.value })} /></Field>
            </div>
            <Checkbox checked={draft.firstOrderOnly} onChange={(v) => set({ firstOrderOnly: v })} label={t('Réservé à la première commande', 'First order only')} />
            <Switch checked={draft.isActive} onChange={(v) => set({ isActive: v })} label={t('Code actif', 'Code active')} />
          </div>
        )}
      </Modal>
    </>
  );
}
