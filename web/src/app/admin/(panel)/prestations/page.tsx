'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { ArrowDown, ArrowUp, Check, CircleDollarSign, Clock, Gift, ImagePlus, Pencil, Plus, Sparkles, Trash2, Wallet, X } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import type { Localized } from '@/lib/types';
import { Thumb, updateAt } from '@/components/admin/bits';
import { Button } from '@/components/ui/button';
import { Badge, EmptyState, ErrorState, SkeletonCards } from '@/components/ui/feedback';
import { Field, Input, MoneyInput, SegmentedControl, Select, Switch } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/layout-bits';
import { LocalizedInput } from '@/components/ui/localized-input';
import { MediaPicker } from '@/components/ui/media-picker';
import { Drawer, useConfirm } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';

interface Option { id?: string; group: string; name: Localized; priceCents: number; extraMinutes: number; isActive: boolean }
interface Svc {
  id: string;
  slug: string;
  name: Localized;
  description: Localized | null;
  instructions: Localized | null;
  durationMinutes: number;
  bufferMinutes: number | null;
  priceCents: number;
  priceFrom: boolean;
  depositType: 'NONE' | 'PERCENT' | 'AMOUNT';
  depositValue: number;
  depositCents: number;
  paymentMode?: 'FREE' | 'DEPOSIT' | 'FULL';
  isActive: boolean;
  options: Option[];
  images: { mediaId: string; frame: string; thumbUrl: string | null; url: string | null }[];
  appointmentsCount?: number;
}
interface Draft {
  id?: string;
  name: Localized;
  description: Localized;
  instructions: Localized;
  durationMinutes: number;
  bufferMinutes: number;
  priceCents: number;
  priceFrom: boolean;
  depositType: 'NONE' | 'PERCENT' | 'AMOUNT';
  depositValue: number;
  isActive: boolean;
  options: Option[];
  images: { mediaId: string; frame: string; url: string | null }[];
}
const blank = (): Draft => ({ name: {}, description: {}, instructions: {}, durationMinutes: 120, bufferMinutes: 15, priceCents: 0, priceFrom: false, depositType: 'PERCENT', depositValue: 30, isActive: true, options: [], images: [] });
const toDraft = (s: Svc): Draft => ({ id: s.id, name: s.name ?? {}, description: s.description ?? {}, instructions: s.instructions ?? {}, durationMinutes: s.durationMinutes, bufferMinutes: s.bufferMinutes ?? 0, priceCents: s.priceCents, priceFrom: s.priceFrom, depositType: s.depositType, depositValue: s.depositValue, isActive: s.isActive, options: s.options.map((o) => ({ ...o, group: o.group ?? '' })), images: s.images.map((i) => ({ mediaId: i.mediaId, frame: i.frame, url: i.thumbUrl ?? i.url })) });

export default function ServicesPage() {
  const { t, L, money } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const { can } = useAuth();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['admin', 'services'], queryFn: () => api.get<Svc[]>('/admin/services') });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [editing, setEditing] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin', 'services'] });
  const err = (e: unknown) => toast.error(errorMessage(e));

  const save = useMutation({
    mutationFn: (d: Draft) => {
      const clean = (l: Localized) => Object.fromEntries(Object.entries(l).filter(([, v]) => v?.trim()));
      const body = {
        name: clean(d.name), description: clean(d.description), instructions: clean(d.instructions),
        durationMinutes: d.durationMinutes, bufferMinutes: d.bufferMinutes, priceCents: d.priceCents, priceFrom: d.priceFrom,
        depositType: d.depositType, depositValue: d.depositType === 'NONE' ? 0 : d.depositValue, isActive: d.isActive,
        options: d.options.filter((o) => Object.values(o.name).some((v) => v?.trim())).map((o) => ({ ...(o.id ? { id: o.id } : {}), group: o.group || undefined, name: clean(o.name), priceCents: o.priceCents, extraMinutes: o.extraMinutes, isActive: o.isActive })),
        images: d.images.map((i) => ({ mediaId: i.mediaId, frame: i.frame })),
      };
      return d.id ? api.patch(`/admin/services/${d.id}`, body) : api.post('/admin/services', body);
    },
    onSuccess: () => { toast.success(t('Prestation enregistrée', 'Service saved')); setDraft(null); refresh(); },
    onError: err,
  });
  const reorder = useMutation({ mutationFn: (ids: string[]) => api.put('/admin/services/reorder', { ids }), onSuccess: refresh, onError: err });
  const toggle = useMutation({ mutationFn: (s: Svc) => api.patch(`/admin/services/${s.id}`, { isActive: !s.isActive }), onSuccess: refresh, onError: err });
  const remove = useMutation({ mutationFn: (id: string) => api.del<{ deactivated?: boolean; message?: string }>(`/admin/services/${id}`), onSuccess: (r) => { toast.success(r.deactivated ? (r.message ?? t('Prestation désactivée', 'Service deactivated')) : t('Prestation supprimée', 'Service deleted')); refresh(); }, onError: err });

  const list = data ?? [];
  const move = (i: number, dir: -1 | 1) => { const ids = list.map((s) => s.id); const j = i + dir; if (j < 0 || j >= ids.length) return; [ids[i], ids[j]] = [ids[j], ids[i]]; reorder.mutate(ids); };
  const dur = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? String(m % 60).padStart(2, '0') : ''}` : `${m} min`);

  return (
    <>
      <PageHeader title={t('Prestations', 'Services')} description={t('Vos coiffures et soins sur rendez-vous : durée, prix, acompte et options.', 'Your braiding and care services: duration, price, deposit and options.')} actions={can('agenda') && <Button icon={Plus} onClick={() => { setDraft(blank()); setEditing(true); }}>{t('Nouvelle prestation', 'New service')}</Button>} />
      {isError ? <ErrorState onRetry={() => refetch()} /> : isLoading ? <SkeletonCards count={3} /> : !list.length ? (
        <div className="card"><EmptyState icon={Sparkles} title={t('Aucune prestation', 'No services')} text={t('Ex. : Box braids, Tresses collées, Vanilles.', 'E.g. Box braids, Cornrows, Twists.')} /></div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.map((s, i) => (
            <motion.article key={s.id} layout initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.04 }} className={cx('card card-hover flex flex-col overflow-hidden', !s.isActive && 'opacity-70')}>
              <div className="relative h-36 bg-soft">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {s.images[0] && (s.images[0].url || s.images[0].thumbUrl) && <img src={(s.images[0].url ?? s.images[0].thumbUrl)!} alt="" className="h-full w-full object-cover" />}
                {!s.isActive && <span className="absolute left-3 top-3"><Badge tone="neutral">{t('Masquée', 'Hidden')}</Badge></span>}
              </div>
              <div className="flex flex-1 flex-col gap-3 p-4">
                <h3 className="text-lg font-semibold leading-tight">{L(s.name)}</h3>
                <div className="flex flex-wrap gap-2 text-sm text-muted">
                  <span className="inline-flex items-center gap-1"><Clock className="h-4 w-4" />{dur(s.durationMinutes)}</span>
                  <span className="inline-flex items-center gap-1"><Wallet className="h-4 w-4" />{s.priceFrom ? `${t('dès', 'from')} ` : ''}{money(s.priceCents)}</span>
                  {s.paymentMode === 'FULL' ? <Badge tone="warning">{t('Paiement intégral', 'Full payment')}</Badge> : s.depositCents > 0 ? <Badge tone="info">{t('Acompte', 'Deposit')} {money(s.depositCents)}</Badge> : <Badge tone="success">{t('Gratuit', 'Free')}</Badge>}
                </div>
                <p className="text-xs text-muted">{s.options.length} {t('option(s)', 'option(s)')} · {s.appointmentsCount ?? 0} {t('rendez-vous', 'appointment(s)')}</p>
                {can('agenda') && (
                  <div className="mt-auto flex items-center justify-between border-t border-line pt-3">
                    <Switch checked={s.isActive} onChange={() => toggle.mutate(s)} label={t('En ligne', 'Live')} />
                    <div className="flex">
                      <Button size="icon" variant="ghost" icon={ArrowUp} aria-label="←" disabled={i === 0} onClick={() => move(i, -1)} />
                      <Button size="icon" variant="ghost" icon={ArrowDown} aria-label="→" disabled={i === list.length - 1} onClick={() => move(i, 1)} />
                      <Button size="icon" variant="ghost" icon={Pencil} aria-label={t('Modifier', 'Edit')} onClick={() => { setDraft(toDraft(s)); setEditing(false); }} />
                      <Button size="icon" variant="ghost" icon={Trash2} className="text-bad" aria-label={t('Supprimer', 'Delete')} onClick={async () => { if (await confirm({ title: t('Supprimer cette prestation ?', 'Delete this service?'), message: t('Si des rendez-vous existent, elle sera simplement désactivée.', 'If appointments exist it will just be deactivated.'), danger: true })) remove.mutate(s.id); }} />
                    </div>
                  </div>
                )}
              </div>
            </motion.article>
          ))}
        </div>
      )}
      <ServiceDrawer draft={draft} setDraft={setDraft} editing={editing} setEditing={setEditing} saving={save.isPending} onSave={(d) => save.mutate(d)} original={draft?.id ? list.find((s) => s.id === draft.id) : undefined} />
    </>
  );
}

function ServiceDrawer({ draft, setDraft, editing, setEditing, saving, onSave, original }: { draft: Draft | null; setDraft: (d: Draft | null) => void; editing: boolean; setEditing: (b: boolean) => void; saving: boolean; onSave: (d: Draft) => void; original?: Svc }) {
  const { t, money } = useI18n();
  const [media, setMedia] = useState(false);
  const [local, setLocal] = useState<Draft | null>(draft);
  useEffect(() => setLocal(draft), [draft]);
  const d = local;
  const set = (patch: Partial<Draft>) => d && setLocal({ ...d, ...patch });
  const [mode, setMode] = useState<'FREE' | 'DEPOSIT' | 'FULL'>('FREE');
  useEffect(() => {
    if (!draft) return;
    const full = draft.depositType === 'PERCENT' ? draft.depositValue >= 100 : draft.depositType === 'AMOUNT' && draft.priceCents > 0 && draft.depositValue >= draft.priceCents;
    setMode(draft.depositType === 'NONE' ? 'FREE' : full ? 'FULL' : 'DEPOSIT');
  }, [draft]);
  const chooseMode = (m: 'FREE' | 'DEPOSIT' | 'FULL') => {
    if (!d) return;
    setMode(m);
    if (m === 'FREE') set({ depositType: 'NONE', depositValue: 0 });
    else if (m === 'FULL') set({ depositType: 'PERCENT', depositValue: 100 });
    else set({ depositType: 'PERCENT', depositValue: d.depositType === 'PERCENT' && d.depositValue > 0 && d.depositValue < 100 ? d.depositValue : 30 });
  };
  const valid = !!d && Object.values(d.name).some((v) => v?.trim()) && d.priceCents >= 0 && d.durationMinutes >= 5;
  const deposit = d ? (d.depositType === 'PERCENT' ? Math.round((d.priceCents * Math.min(100, d.depositValue)) / 100) : d.depositType === 'AMOUNT' ? Math.min(d.priceCents, d.depositValue) : 0) : 0;

  return (
    <>
      <Drawer open={!!draft} onClose={() => setDraft(null)} width="max-w-2xl" title={d?.id ? t('Prestation', 'Service') : t('Nouvelle prestation', 'New service')}
        footer={editing ? <><Button variant="ghost" onClick={() => { if (d?.id && original) { setLocal(toDraft(original)); setEditing(false); } else setDraft(null); }}>{t('Annuler', 'Cancel')}</Button><Button loading={saving} disabled={!valid} onClick={() => d && onSave(d)}>{t('Enregistrer', 'Save')}</Button></> : <Button icon={Pencil} onClick={() => setEditing(true)}>{t('Modifier', 'Edit')}</Button>}>
        {d && (
          <fieldset disabled={!editing} className="min-w-0 space-y-6 border-0 p-0">
            <LocalizedInput label={t('Nom', 'Name')} required value={d.name} onChange={(v) => set({ name: v })} />
            <LocalizedInput label={t('Description', 'Description')} multiline rows={3} value={d.description} onChange={(v) => set({ description: v })} />
            <LocalizedInput label={t('Consignes avant le rendez-vous', 'Pre-appointment instructions')} multiline rows={3} value={d.instructions} onChange={(v) => set({ instructions: v })} placeholder={t('Cheveux lavés, démêlés et secs…', 'Hair washed, detangled and dry…')} />
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={t('Durée (min)', 'Duration (min)')} required><Input type="number" min={5} step={5} value={d.durationMinutes} onChange={(e) => set({ durationMinutes: Math.max(5, Number(e.target.value) || 5) })} /></Field>
              <Field label={t('Pause après (min)', 'Buffer after (min)')}><Input type="number" min={0} step={5} value={d.bufferMinutes} onChange={(e) => set({ bufferMinutes: Math.max(0, Number(e.target.value) || 0) })} /></Field>
              <Field label={t('Prix', 'Price')} required><MoneyInput cents={d.priceCents} onChange={(c) => set({ priceCents: c ?? 0 })} /></Field>
            </div>
            <Switch checked={d.priceFrom} onChange={(v) => set({ priceFrom: v })} label={t('Afficher « à partir de »', 'Show “from” price')} description={t('Le prix final dépend des options choisies.', 'The final price depends on the chosen options.')} />
            <div className="card-soft space-y-4 p-4">
              <div>
                <p className="font-semibold">{t('Paiement à la réservation', 'Payment when booking')}</p>
                <p className="text-xs text-muted">{t('Choisissez ce que la cliente règle en ligne pour valider son rendez-vous.', 'Choose what the customer pays online to confirm the appointment.')}</p>
              </div>
              <div role="radiogroup" className="grid gap-3 sm:grid-cols-3">
                {([
                  { v: 'FREE', icon: Gift, title: t('Réservation gratuite', 'Free booking'), desc: t('Rien à payer en ligne', 'Nothing to pay online') },
                  { v: 'DEPOSIT', icon: Wallet, title: t('Paiement partiel', 'Partial payment'), desc: t('Acompte, solde sur place', 'Deposit, balance on site') },
                  { v: 'FULL', icon: CircleDollarSign, title: t('Paiement intégral', 'Full payment'), desc: t('Tout réglé en ligne', 'All paid online') },
                ] as const).map((m) => (
                  <button key={m.v} type="button" role="radio" aria-checked={mode === m.v} onClick={() => chooseMode(m.v)}
                    className={cx('relative rounded-2xl border p-3 text-left transition', mode === m.v ? 'border-primary bg-primary/5 ring-2 ring-primary/30' : 'border-line hover:border-primary/50')}>
                    <m.icon className={cx('mb-1.5 h-5 w-5', mode === m.v ? 'text-primary' : 'text-muted')} />
                    <span className="block text-sm font-semibold">{m.title}</span>
                    <span className="block text-xs text-muted">{m.desc}</span>
                    {mode === m.v && <motion.span layoutId="pay-mode-check" className="absolute right-2 top-2 grid h-5 w-5 place-items-center rounded-full bg-primary text-on-primary"><Check className="h-3 w-3" /></motion.span>}
                  </button>
                ))}
              </div>
              {mode === 'DEPOSIT' && (
                <div className="space-y-3">
                  <SegmentedControl value={d.depositType === 'AMOUNT' ? 'AMOUNT' : 'PERCENT'} onChange={(v) => set({ depositType: v, depositValue: v === 'PERCENT' ? 30 : Math.round(d.priceCents * 0.3) })} options={[{ value: 'PERCENT', label: t('En pourcentage', 'Percentage') }, { value: 'AMOUNT', label: t('Montant fixe', 'Fixed amount') }]} />
                  {d.depositType !== 'AMOUNT' && <Field label={t('Pourcentage du prix (1 à 99 %)', 'Share of the price (1–99%)')}><Input type="number" min={1} max={99} value={d.depositValue} onChange={(e) => set({ depositValue: Math.min(99, Math.max(1, Number(e.target.value) || 1)) })} /></Field>}
                  {d.depositType === 'AMOUNT' && <Field label={t('Montant de l’acompte', 'Deposit amount')}><MoneyInput cents={d.depositValue} onChange={(c) => set({ depositValue: Math.min(c ?? 0, Math.max(0, d.priceCents - 1)) })} /></Field>}
                </div>
              )}
              <p className="rounded-2xl bg-soft px-3 py-2 text-sm text-muted">
                {mode === 'FREE' && t('La cliente réserve sans rien payer : le rendez-vous est confirmé tout de suite ou après votre validation (réglage « confirmation automatique »).', 'The customer books without paying: the appointment is confirmed immediately or after your approval (“auto-confirm” setting).')}
                {mode === 'DEPOSIT' && <>{t('Acompte demandé :', 'Deposit requested:')} <strong className="text-ink">{money(deposit)}</strong> · {t('reste sur place :', 'balance on site:')} <strong className="text-ink">{money(Math.max(0, d.priceCents - deposit))}</strong>. {t('Elle peut aussi choisir de tout payer.', 'She can also choose to pay everything.')}</>}
                {mode === 'FULL' && <>{t('Montant réglé en ligne :', 'Paid online:')} <strong className="text-ink">{money(d.priceCents)}</strong> {t('(options comprises).', '(options included).')}</>}
              </p>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between"><p className="font-semibold">{t('Options', 'Options')}</p><Button size="sm" variant="outline" icon={Plus} onClick={() => set({ options: [...d.options, { group: '', name: {}, priceCents: 0, extraMinutes: 0, isActive: true }] })}>{t('Ajouter', 'Add')}</Button></div>
              <p className="mb-3 text-xs text-muted">{t('Longueur, rajouts, lavage… Chaque option ajoute un prix et/ou une durée.', 'Length, extensions, wash… Each option adds a price and/or duration.')}</p>
              <div className="space-y-3">
                {d.options.map((o, i) => (
                  <div key={o.id ?? i} className="rounded-3xl border border-line p-4">
                    <div className="grid gap-3 sm:grid-cols-3">
                      <Field label={t('Groupe', 'Group')}><Input value={o.group} onChange={(e) => set({ options: updateAt(d.options, i, { group: e.target.value }) })} placeholder="longueur" /></Field>
                      <Field label={t('Supplément', 'Extra price')}><MoneyInput cents={o.priceCents} onChange={(c) => set({ options: updateAt(d.options, i, { priceCents: c ?? 0 }) })} /></Field>
                      <Field label={t('Temps en plus (min)', 'Extra time (min)')}><Input type="number" min={0} step={5} value={o.extraMinutes} onChange={(e) => set({ options: updateAt(d.options, i, { extraMinutes: Math.max(0, Number(e.target.value) || 0) }) })} /></Field>
                    </div>
                    <LocalizedInput className="mt-3" label={t("Nom de l'option", 'Option name')} value={o.name} onChange={(v) => set({ options: updateAt(d.options, i, { name: v }) })} />
                    <div className="mt-3 flex items-center justify-between"><Switch checked={o.isActive} onChange={(v) => set({ options: updateAt(d.options, i, { isActive: v }) })} label={t('Active', 'Active')} /><Button size="sm" variant="ghost" icon={X} className="text-bad" onClick={() => set({ options: d.options.filter((_, idx) => idx !== i) })}>{t('Retirer', 'Remove')}</Button></div>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between"><p className="font-semibold">{t('Photos', 'Photos')}</p><Button size="sm" variant="outline" icon={ImagePlus} onClick={() => setMedia(true)}>{t('Ajouter', 'Add')}</Button></div>
              <div className="flex flex-wrap gap-3">
                {d.images.map((im, i) => (
                  <div key={im.mediaId} className="relative">
                    <Thumb src={im.url} className="h-20 w-20" />
                    <button type="button" aria-label={t('Retirer', 'Remove')} onClick={() => set({ images: d.images.filter((_, idx) => idx !== i) })} className="absolute -right-1.5 -top-1.5 grid h-6 w-6 place-items-center rounded-full bg-ink text-canvas disabled:hidden"><X className="h-3.5 w-3.5" /></button>
                  </div>
                ))}
              </div>
            </div>
            <Switch checked={d.isActive} onChange={(v) => set({ isActive: v })} label={t('Réservable en ligne', 'Bookable online')} />
          </fieldset>
        )}
      </Drawer>
      <MediaPicker open={media} multiple onClose={() => setMedia(false)} onSelect={(m) => d && set({ images: [...d.images, ...m.filter((x) => !d.images.some((i) => i.mediaId === x.id)).map((x) => ({ mediaId: x.id, frame: x.frame || 'ROUNDED', url: x.thumbUrl ?? x.url }))] })} />
    </>
  );
}
