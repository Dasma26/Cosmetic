'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ImageIcon, RotateCcw, X } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import type { Localized } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { EditableSection } from '@/components/ui/editable-section';
import { Field, Input, MoneyInput, Select, SegmentedControl, Switch, Textarea } from '@/components/ui/form';
import { LocalizedInput } from '@/components/ui/localized-input';
import { MediaPicker } from '@/components/ui/media-picker';
import { useConfirm } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';
import { TagInput } from './bits';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Obj = Record<string, any>;
export interface SettingsPayload {
  settings: Record<string, Obj>;
  defaults: Record<string, Obj>;
  tenant: { id: string; slug: string; name: string; defaultLocale: string; locales: string[]; currency: string; timezone: string; modules: Record<string, boolean> };
}

export const useSettings = () => useQuery({ queryKey: ['admin', 'settings'], queryFn: () => api.get<SettingsPayload>('/admin/settings') });

/** Brouillon local d'une section de réglages + enregistrement / réinitialisation */
export function useSection(section: string, base: Obj | undefined) {
  const qc = useQueryClient();
  const { t } = useI18n();
  const confirm = useConfirm();
  const toast = useToast();
  const [draft, setDraft] = useState<Obj>(base ?? {});
  useEffect(() => { setDraft(base ?? {}); }, [base]);
  const done = () => { qc.invalidateQueries({ queryKey: ['admin', 'settings'] }); qc.invalidateQueries({ queryKey: ['site-config'] }); };
  const save = async (extra?: Obj) => { await api.patch(`/admin/settings/${section}`, extra ?? draft); done(); };
  const reset = async () => {
    if (!(await confirm({ title: t('Revenir aux valeurs d’origine ?', 'Restore default values?'), message: t('Cette section retrouvera les réglages par défaut de la plateforme.', 'This section goes back to the platform defaults.'), danger: true }))) return;
    try { await api.post(`/admin/settings/${section}/reset`); done(); toast.success(t('Valeurs d’origine restaurées', 'Defaults restored')); } catch (e) { toast.error(errorMessage(e)); }
  };
  const set = (patch: Obj) => setDraft((d) => ({ ...d, ...patch }));
  const cancel = () => setDraft(base ?? {});
  return { draft, set, save, reset, cancel };
}

function Grid({ children, cols = 2 }: { children: ReactNode; cols?: 1 | 2 | 3 }) {
  return <div className={cx('grid gap-4', cols === 2 && 'sm:grid-cols-2', cols === 3 && 'sm:grid-cols-3')}>{children}</div>;
}
const ResetBtn = ({ onClick }: { onClick: () => void }) => {
  const { t } = useI18n();
  return <div className="mt-5 border-t border-line pt-3"><Button type="button" variant="ghost" size="sm" icon={RotateCcw} onClick={onClick}>{t('Valeurs d’origine', 'Restore defaults')}</Button></div>;
};

/** Champ image de la médiathèque */
export function ImageField({ label, value, onChange, hint }: { label: string; value: string | null | undefined; onChange: (url: string | null) => void; hint?: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <Field label={label} hint={hint}>
      <div className="flex items-center gap-3">
        <span className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-2xl border border-line bg-soft">{/* eslint-disable-next-line @next/next/no-img-element */}{value ? <img src={value} alt="" className="h-full w-full object-contain" /> : <ImageIcon className="h-6 w-6 text-muted" />}</span>
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>{value ? t('Changer', 'Change') : t('Choisir', 'Choose')}</Button>
        {value && <Button type="button" variant="ghost" size="icon" aria-label="remove" onClick={() => onChange(null)}><X className="h-4 w-4" /></Button>}
      </div>
      <MediaPicker open={open} onClose={() => setOpen(false)} onSelect={(m) => { setOpen(false); if (m[0]) onChange(m[0].url ?? m[0].jpegUrl); }} />
    </Field>
  );
}

// ───────────── Boutique (identité, légal, réseaux) ─────────────

export function ShopSection({ base }: { base: Obj | undefined }) {
  const { t } = useI18n();
  const s = useSection('shop', base);
  const d = s.draft;
  const addr = d.address ?? {};
  // Les réseaux sociaux ont leur propre onglet : on ne les renvoie jamais d'ici (évite d'écraser avec une ancienne valeur)
  const saveShop = () => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { socials, ...rest } = d;
    return s.save(rest);
  };
  return (
    <EditableSection title={t('Identité et mentions légales', 'Identity and legal details')} description={t('Affichées sur le site, les factures et les e-mails.', 'Shown on the site, invoices and emails.')} onSave={saveShop} onCancel={s.cancel}>
      <div className="space-y-4">
        <Grid>
          <Field label={t('Nom commercial', 'Trade name')}><Input value={d.tradeName ?? ''} onChange={(e) => s.set({ tradeName: e.target.value })} /></Field>
          <Field label={t('Raison sociale', 'Legal name')}><Input value={d.legalName ?? ''} onChange={(e) => s.set({ legalName: e.target.value })} /></Field>
          <Field label={t('E-mail de contact', 'Contact email')}><Input type="email" value={d.email ?? ''} onChange={(e) => s.set({ email: e.target.value })} /></Field>
          <Field label={t('Téléphone', 'Phone')}><Input type="tel" value={d.phone ?? ''} onChange={(e) => s.set({ phone: e.target.value })} /></Field>
          <Field label="SIRET"><Input value={d.siret ?? ''} onChange={(e) => s.set({ siret: e.target.value })} /></Field>
          <Field label={t('N° de TVA', 'VAT number')}><Input value={d.vatNumber ?? ''} onChange={(e) => s.set({ vatNumber: e.target.value })} /></Field>
          <Field label={t('Forme juridique', 'Legal form')}><Input value={d.legalForm ?? ''} onChange={(e) => s.set({ legalForm: e.target.value })} placeholder={t('Entreprise individuelle, SASU…', 'Sole trader, Ltd…')} /></Field>
          <Field label={t('Directeur de la publication', 'Publication director')}><Input value={d.responsiblePerson ?? ''} onChange={(e) => s.set({ responsiblePerson: e.target.value })} placeholder={t('Nom et prénom', 'Full name')} /></Field>
          <Field label={t('Médiateur de la consommation', 'Consumer mediator')}><Input value={d.mediatorName ?? ''} onChange={(e) => s.set({ mediatorName: e.target.value })} placeholder={t('Nom du médiateur', 'Mediator name')} /></Field>
          <Field label={t('Site du médiateur', 'Mediator website')}><Input type="url" inputMode="url" value={d.mediatorUrl ?? ''} onChange={(e) => s.set({ mediatorUrl: e.target.value })} placeholder="https://…" /></Field>
        </Grid>
        <Field label={t('Adresse', 'Address')}>
          <div className="space-y-3">
            <Input value={addr.line1 ?? ''} onChange={(e) => s.set({ address: { ...addr, line1: e.target.value } })} placeholder={t('Numéro et rue', 'Street')} />
            <Grid cols={3}>
              <Input value={addr.postalCode ?? ''} onChange={(e) => s.set({ address: { ...addr, postalCode: e.target.value } })} placeholder={t('Code postal', 'Postcode')} />
              <Input value={addr.city ?? ''} onChange={(e) => s.set({ address: { ...addr, city: e.target.value } })} placeholder={t('Ville', 'City')} />
              <Input value={addr.country ?? ''} onChange={(e) => s.set({ address: { ...addr, country: e.target.value.toUpperCase().slice(0, 2) } })} placeholder="FR" />
            </Grid>
          </div>
        </Field>
        <Grid cols={3}>
          <Field label={t('Préfixe des commandes', 'Order prefix')}><Input value={d.orderPrefix ?? ''} onChange={(e) => s.set({ orderPrefix: e.target.value })} placeholder="DAS" /></Field>
          <Field label={t('Préfixe des factures', 'Invoice prefix')}><Input value={d.invoicePrefix ?? ''} onChange={(e) => s.set({ invoicePrefix: e.target.value })} placeholder="FA" /></Field>
          <Field label={t('Retours (jours)', 'Returns (days)')}><Input type="number" min={0} value={d.returnPolicyDays ?? 14} onChange={(e) => s.set({ returnPolicyDays: Number(e.target.value) })} /></Field>
        </Grid>
      </div>
    </EditableSection>
  );
}

// ───────────── Logos ─────────────

export function BrandingSection({ base }: { base: Obj | undefined }) {
  const { t } = useI18n();
  const s = useSection('branding', base);
  const d = s.draft;
  return (
    <EditableSection title={t('Logos et icônes', 'Logos and icons')} description={t('Le logo apparaît dans l’en-tête, les e-mails et les factures.', 'The logo appears in the header, emails and invoices.')} onSave={() => s.save()} onCancel={s.cancel}>
      <Grid>
        <ImageField label={t('Logo (thème clair)', 'Logo (light theme)')} value={d.logoUrl} onChange={(v) => s.set({ logoUrl: v })} />
        <ImageField label={t('Logo (thème sombre)', 'Logo (dark theme)')} value={d.logoDarkUrl} onChange={(v) => s.set({ logoDarkUrl: v })} hint={t('Facultatif : version claire du logo.', 'Optional: a light version of the logo.')} />
        <ImageField label={t('Favicon', 'Favicon')} value={d.faviconUrl} onChange={(v) => s.set({ faviconUrl: v })} />
        <ImageField label={t('Icône d’application', 'App icon')} value={d.appIconUrl} onChange={(v) => s.set({ appIconUrl: v })} hint={t('Utilisée si le site est installé sur un écran d’accueil.', 'Used when the site is installed on a home screen.')} />
        <ImageField label={t('Filigrane des photos', 'Photo watermark')} value={d.watermarkUrl} onChange={(v) => s.set({ watermarkUrl: v })} hint={t('Appliqué depuis le studio photo.', 'Applied from the photo studio.')} />
      </Grid>
    </EditableSection>
  );
}

// ───────────── Thème ─────────────

const COLOR_KEYS: [string, string, string][] = [
  ['primary', 'Couleur principale', 'Main colour'], ['primaryHover', 'Principale (survol)', 'Main (hover)'], ['onPrimary', 'Texte sur principale', 'Text on main'],
  ['background', 'Fond', 'Background'], ['surface', 'Cartes', 'Cards'], ['softBackground', 'Fond doux', 'Soft background'],
  ['text', 'Texte', 'Text'], ['textSecondary', 'Texte secondaire', 'Secondary text'], ['border', 'Bordures', 'Borders'],
  ['success', 'Succès', 'Success'], ['warning', 'Alerte', 'Warning'], ['error', 'Erreur', 'Error'],
];
const FONTS = ['Playfair Display', 'Jost', 'Cormorant Garamond', 'Poppins', 'Inter', 'DM Sans', 'Lora', 'Montserrat', 'Nunito', 'Raleway'];

function ColorRow({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center gap-3 rounded-2xl border border-line p-2">
      <input type="color" value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#000000'} onChange={(e) => onChange(e.target.value.toUpperCase())} className="h-9 w-9 shrink-0 cursor-pointer rounded-xl border-0 bg-transparent p-0 disabled:cursor-not-allowed" />
      <span className="min-w-0 flex-1 truncate text-sm">{label}</span>
      <input value={value} onChange={(e) => onChange(e.target.value)} className="w-24 rounded-lg bg-soft px-2 py-1 text-xs uppercase" maxLength={7} />
    </label>
  );
}

function ThemePreview({ c, fonts }: { c: Obj; fonts: Obj }) {
  return (
    <div className="overflow-hidden rounded-3xl border" style={{ background: c.background, borderColor: c.border, color: c.text }}>
      <div className="flex items-center justify-between px-4 py-3" style={{ background: c.surface, borderBottom: `1px solid ${c.border}` }}>
        <strong style={{ fontFamily: `'${fonts?.heading}', serif` }}>Les Soins Dasma</strong>
        <span className="text-xs" style={{ color: c.textSecondary }}>Boutique · Rendez-vous</span>
      </div>
      <div className="space-y-3 p-4" style={{ fontFamily: `'${fonts?.body}', sans-serif` }}>
        <h4 className="text-xl" style={{ fontFamily: `'${fonts?.heading}', serif` }}>Soin nourrissant</h4>
        <p className="text-sm" style={{ color: c.textSecondary }}>Hydrate, nourrit et sublime vos longueurs.</p>
        <div className="flex flex-wrap gap-2">
          <span className="rounded-full px-4 py-2 text-sm font-medium" style={{ background: c.primary, color: c.onPrimary }}>Ajouter au panier</span>
          <span className="rounded-full px-4 py-2 text-sm" style={{ background: c.softBackground }}>Détails</span>
        </div>
        <div className="flex gap-2 text-xs"><span style={{ color: c.success }}>● En stock</span><span style={{ color: c.warning }}>● Bientôt épuisé</span><span style={{ color: c.error }}>● Épuisé</span></div>
      </div>
    </div>
  );
}

export function ThemeSection({ base, defaults }: { base: Obj | undefined; defaults: Obj | undefined }) {
  const { t } = useI18n();
  const s = useSection('theme', base);
  const d = s.draft;
  const [mode, setMode] = useState<'light' | 'dark'>('light');
  const colors = { ...(defaults?.[mode] ?? {}), ...(d[mode] ?? {}) };
  const radius = d.radius ?? {};
  return (
    <EditableSection title={t('Couleurs, polices et formes', 'Colours, fonts and shapes')} description={t('Le site change instantanément pour toutes vos clientes. Le thème clair s’affiche par défaut ; le sombre s’active sur demande.', 'The site updates for every visitor. Light is the default; dark is opt-in.')} onSave={() => s.save()} onCancel={s.cancel}>
      <div className="space-y-5">
        <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
          <div className="space-y-4">
            <SegmentedControl value={mode} onChange={setMode} options={[{ value: 'light', label: t('Thème clair', 'Light') }, { value: 'dark', label: t('Thème sombre', 'Dark') }]} />
            <div className="grid gap-2 sm:grid-cols-2">
              {COLOR_KEYS.map(([k, fr, en]) => <ColorRow key={`${mode}-${k}`} label={t(fr, en)} value={colors[k] ?? '#000000'} onChange={(v) => s.set({ [mode]: { ...(d[mode] ?? {}), [k]: v } })} />)}
            </div>
          </div>
          <div className="xl:sticky xl:top-20 xl:self-start"><ThemePreview c={colors} fonts={d.fonts ?? defaults?.fonts ?? {}} /></div>
        </div>
        <Grid>
          <Field label={t('Police des titres', 'Heading font')}><Select value={d.fonts?.heading ?? 'Playfair Display'} onChange={(e) => s.set({ fonts: { ...(d.fonts ?? {}), heading: e.target.value } })}>{FONTS.map((f) => <option key={f}>{f}</option>)}</Select></Field>
          <Field label={t('Police du texte', 'Body font')}><Select value={d.fonts?.body ?? 'Jost'} onChange={(e) => s.set({ fonts: { ...(d.fonts ?? {}), body: e.target.value } })}>{FONTS.map((f) => <option key={f}>{f}</option>)}</Select></Field>
        </Grid>
        <Grid cols={3}>
          {([['card', 'Cartes', 'Cards', 40], ['button', 'Boutons', 'Buttons', 999], ['input', 'Champs', 'Fields', 40]] as const).map(([k, fr, en, max]) => (
            <Field key={k} label={`${t(fr, en)} (px)`}><Input type="number" min={0} max={max} value={radius[k] ?? 0} onChange={(e) => s.set({ radius: { ...radius, [k]: Number(e.target.value) } })} /></Field>
          ))}
        </Grid>
        <Field label={t('Mode à l’ouverture', 'Mode on first visit')}>
          <SegmentedControl value={d.defaultMode ?? 'light'} onChange={(v) => s.set({ defaultMode: v })} options={[{ value: 'light', label: t('Clair', 'Light') }, { value: 'dark', label: t('Sombre', 'Dark') }, { value: 'system', label: t('Selon l’appareil', 'Device') }]} />
        </Field>
        <ResetBtn onClick={s.reset} />
      </div>
    </EditableSection>
  );
}

// ───────────── Commande ─────────────

export function CheckoutSection({ base }: { base: Obj | undefined }) {
  const { t } = useI18n();
  const s = useSection('checkout', base);
  const d = s.draft;
  return (
    <EditableSection title={t('Commande et paiement', 'Checkout and payment')} onSave={() => s.save()} onCancel={s.cancel}>
      <div className="space-y-4">
        <Switch checked={!!d.guestCheckout} onChange={(v) => s.set({ guestCheckout: v })} label={t('Commande sans compte', 'Guest checkout')} description={t('Désactivé : un compte est nécessaire pour suivre ses commandes.', 'Off: an account is needed to track orders.')} />
        <Grid>
          <Field label={t('Livraison offerte dès', 'Free shipping from')} hint={t('0 = jamais', '0 = never')}><MoneyInput cents={d.freeShippingThresholdCents} onChange={(v) => s.set({ freeShippingThresholdCents: v ?? 0 })} /></Field>
          <Field label={t('Commande minimum', 'Minimum order')}><MoneyInput cents={d.minOrderCents} onChange={(v) => s.set({ minOrderCents: v ?? 0 })} /></Field>
          <Field label={t('Délai pour payer (minutes)', 'Time to pay (minutes)')} hint={t('Entre 10 et 1440. Le stock réservé est libéré ensuite.', 'Between 10 and 1440. Held stock is released afterwards.')}><Input type="number" min={10} max={1440} value={d.orderPaymentTimeoutMinutes ?? 30} onChange={(e) => s.set({ orderPaymentTimeoutMinutes: Number(e.target.value) })} /></Field>
          <Field label={t('Seuil « stock bas » par défaut', 'Default low-stock threshold')}><Input type="number" min={0} value={d.lowStockDefault ?? 5} onChange={(e) => s.set({ lowStockDefault: Number(e.target.value) })} /></Field>
        </Grid>
        <div className="space-y-4 rounded-2xl border border-line p-4">
          <Switch checked={d.abandonedCartEnabled !== false} onChange={(v) => s.set({ abandonedCartEnabled: v })} label={t('Relance des paniers abandonnés', 'Abandoned cart reminders')} description={t('Un e-mail de rappel est envoyé une seule fois, avec le contenu du panier et un lien pour le reprendre.', 'A single reminder e-mail is sent with the cart contents and a link to resume it.')} />
          {d.abandonedCartEnabled !== false && (
            <Grid>
              <Field label={t('Relancer après (heures)', 'Remind after (hours)')} hint={t('Entre 1 et 72.', 'Between 1 and 72.')}><Input type="number" min={1} max={72} value={d.abandonedCartHours ?? 3} onChange={(e) => s.set({ abandonedCartHours: Number(e.target.value) })} /></Field>
              <Field label={t('Code promo offert (facultatif)', 'Promo code offered (optional)')} hint={t('Créez-le d’abord dans Promotions.', 'Create it first in Promotions.')}><Input value={d.abandonedCartPromoCode ?? ''} maxLength={30} onChange={(e) => s.set({ abandonedCartPromoCode: e.target.value.trim().toUpperCase() })} placeholder="RETOUR10" /></Field>
            </Grid>
          )}
        </div>
        <ResetBtn onClick={s.reset} />
      </div>
    </EditableSection>
  );
}

// ───────────── Rendez-vous ─────────────

export function BookingSection({ base }: { base: Obj | undefined }) {
  const { t } = useI18n();
  const s = useSection('booking', base);
  const d = s.draft;
  const reminders: number[] = d.reminders ?? [];
  const fmt = (m: number) => (m % 1440 === 0 ? `${m / 1440} ${t('j', 'd')}` : m % 60 === 0 ? `${m / 60} h` : `${m} min`);
  return (
    <EditableSection title={t('Rendez-vous', 'Appointments')} onSave={() => s.save()} onCancel={s.cancel}>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Switch checked={!!d.autoConfirm} onChange={(v) => s.set({ autoConfirm: v })} label={t('Confirmation automatique', 'Auto-confirm')} description={t('Sinon, vous validez chaque demande.', 'Otherwise you approve each request.')} />
          <Switch checked={!!d.requireAccount} onChange={(v) => s.set({ requireAccount: v })} label={t('Compte obligatoire pour réserver', 'Account required to book')} />
          <Switch checked={!!d.depositRefundableOnCancel} onChange={(v) => s.set({ depositRefundableOnCancel: v })} label={t('Acompte remboursé si annulation dans les délais', 'Refund deposit on timely cancellation')} />
        </div>
        {/* Paiement à la réservation : gratuit, acompte au choix de la cliente, ou totalité */}
        <div className="card-soft space-y-3 p-4">
          <div>
            <p className="font-semibold">{t('Paiement à la réservation', 'Payment when booking')}</p>
            <p className="text-xs text-muted">{t('La cliente choisit : payer sur place, verser un acompte du montant de son choix, ou tout régler en ligne.', 'The customer chooses: pay on site, pay a deposit of her choice, or pay everything online.')}</p>
          </div>
          <Switch checked={d.payOnSite !== false} onChange={(v) => s.set({ payOnSite: v })} label={t('Réservation gratuite (paiement sur place possible)', 'Free booking (pay on site allowed)')} description={t('Désactivé : un acompte minimum est exigé pour réserver.', 'Off: a minimum deposit is required to book.')} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('Acompte proposé par défaut (%)', 'Default suggested deposit (%)')} hint={t('Pré-rempli pour la cliente, modifiable. Une prestation peut avoir son propre acompte.', 'Pre-filled for the customer, editable. A service can set its own.')}>
              <Input type="number" min={1} max={99} value={d.defaultDepositPercent ?? 30} onChange={(e) => s.set({ defaultDepositPercent: Math.min(99, Math.max(1, Math.round(Number(e.target.value) || 1))) })} />
            </Field>
            <Field label={t('Acompte minimum en ligne', 'Minimum online deposit')} hint={t('0,50 € au moins (limite du paiement par carte).', 'At least €0.50 (card payment limit).')}>
              <MoneyInput cents={d.minDepositCents ?? 500} onChange={(c) => s.set({ minDepositCents: Math.max(50, c ?? 50) })} />
            </Field>
          </div>
        </div>
        <Grid>
          <Field label={t('Préavis minimum (heures)', 'Minimum notice (hours)')}><Input type="number" min={0} value={d.minNoticeHours ?? 24} onChange={(e) => s.set({ minNoticeHours: Number(e.target.value) })} /></Field>
          <Field label={t('Réservable jusqu’à (jours)', 'Bookable up to (days)')} hint={t(`Jusqu’au ${new Date(Date.now() + Math.min(730, Math.max(1, Number(d.maxHorizonDays ?? 60))) * 86_400_000).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}. Max 730 jours (2 ans).`, `Until ${new Date(Date.now() + Math.min(730, Math.max(1, Number(d.maxHorizonDays ?? 60))) * 86_400_000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}. Max 730 days (2 years).`)}>
            <Input type="number" min={1} max={730} value={d.maxHorizonDays ?? 60} onChange={(e) => s.set({ maxHorizonDays: Math.min(730, Math.max(1, Math.round(Number(e.target.value) || 1))) })} />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {[[90, t('3 mois', '3 months')], [180, t('6 mois', '6 months')], [365, t('1 an', '1 year')], [730, t('2 ans', '2 years')]].map(([n, label]) => (
                <button key={n as number} type="button" onClick={() => s.set({ maxHorizonDays: n as number })} className={`rounded-full border px-3 py-1 text-xs font-medium transition ${(d.maxHorizonDays ?? 60) === n ? 'border-primary bg-primary text-on-primary' : 'border-line text-muted hover:border-primary hover:text-primary'}`}>{label}</button>
              ))}
            </div>
          </Field>
          <Field label={t('Annulation gratuite jusqu’à (heures avant)', 'Free cancellation until (hours before)')}><Input type="number" min={0} value={d.cancelNoticeHours ?? 48} onChange={(e) => s.set({ cancelNoticeHours: Number(e.target.value) })} /></Field>
          <Field label={t('Pas des créneaux', 'Slot step')}><Select value={d.slotStepMinutes ?? 30} onChange={(e) => s.set({ slotStepMinutes: Number(e.target.value) })}>{[10, 15, 20, 30, 45, 60].map((m) => <option key={m} value={m}>{m} min</option>)}</Select></Field>
          <Field label={t('Délai pour payer l’acompte (min)', 'Time to pay deposit (min)')} hint="5 – 120"><Input type="number" min={5} max={120} value={d.holdMinutes ?? 15} onChange={(e) => s.set({ holdMinutes: Number(e.target.value) })} /></Field>
        </Grid>
        <Field label={t('Rappels avant le rendez-vous (minutes)', 'Reminders before appointment (minutes)')} hint={t(`Actuellement : ${reminders.map(fmt).join(', ') || 'aucun'}. Ex. 1440 = 24 h.`, `Currently: ${reminders.map(fmt).join(', ') || 'none'}. E.g. 1440 = 24 h.`)}>
          <TagInput value={reminders.map(String)} onChange={(v) => s.set({ reminders: v.map(Number).filter((n) => Number.isInteger(n) && n > 0) })} placeholder="1440" />
        </Field>
        <LocalizedInput label={t('Lieu des rendez-vous', 'Appointment location')} multiline rows={2} value={d.location as Localized} onChange={(v) => s.set({ location: v })} />
        <ResetBtn onClick={s.reset} />
      </div>
    </EditableSection>
  );
}

// ───────────── TVA ─────────────

export function TaxSection({ base }: { base: Obj | undefined }) {
  const { t } = useI18n();
  const s = useSection('tax', base);
  const d = s.draft;
  return (
    <EditableSection title={t('TVA et factures', 'VAT and invoices')} description={t('Détermine les mentions légales des factures.', 'Sets the legal mentions on invoices.')} onSave={() => s.save()} onCancel={s.cancel}>
      <div className="space-y-4">
        <Field label={t('Régime', 'Regime')}>
          <SegmentedControl value={d.regime ?? 'FRANCHISE'} onChange={(v) => s.set({ regime: v })} options={[{ value: 'FRANCHISE', label: t('Franchise en base (sans TVA)', 'VAT-exempt') }, { value: 'STANDARD', label: t('Assujettie à la TVA', 'VAT-registered') }]} />
        </Field>
        {d.regime === 'STANDARD' ? (
          <Field label={t('Taux de TVA par défaut (%)', 'Default VAT rate (%)')}><Input type="number" min={0} max={30} step={0.1} value={d.defaultRatePercent ?? 20} onChange={(e) => s.set({ defaultRatePercent: Number(e.target.value) })} /></Field>
        ) : (
          <Field label={t('Mention sur les factures', 'Mention on invoices')}><Input value={d.franchiseMention ?? ''} onChange={(e) => s.set({ franchiseMention: e.target.value })} /></Field>
        )}
        <ResetBtn onClick={s.reset} />
      </div>
    </EditableSection>
  );
}

// ───────────── Notifications ─────────────

export function NotificationsSection({ base }: { base: Obj | undefined }) {
  const { t } = useI18n();
  const s = useSection('notifications', base);
  const d = s.draft;
  return (
    <EditableSection title={t('Alertes et expéditeur', 'Alerts and sender')} description={t('Qui reçoit les alertes (commande, rendez-vous, stock bas…) et comment vos e-mails sont signés.', 'Who receives alerts and how your emails are signed.')} onSave={() => s.save()} onCancel={s.cancel}>
      <div className="space-y-4">
        <Field label={t('Adresses qui reçoivent les alertes', 'Alert recipients')} hint={t('Entrée ou virgule pour ajouter.', 'Press Enter or comma to add.')}>
          <TagInput value={d.adminEmails ?? []} onChange={(v) => s.set({ adminEmails: v })} placeholder="vous@exemple.fr" />
        </Field>
        <Grid>
          <Field label={t('Nom de l’expéditeur', 'Sender name')}><Input value={d.senderName ?? ''} onChange={(e) => s.set({ senderName: e.target.value })} /></Field>
          <Field label={t('Adresse de réponse', 'Reply-to address')}><Input type="email" value={d.replyTo ?? ''} onChange={(e) => s.set({ replyTo: e.target.value })} /></Field>
        </Grid>
      </div>
    </EditableSection>
  );
}

// ───────────── Vacances ─────────────

export function VacationSection({ base }: { base: Obj | undefined }) {
  const { t } = useI18n();
  const s = useSection('vacation', base);
  const d = s.draft;
  return (
    <EditableSection title={t('Mode vacances', 'Holiday mode')} description={t('Suspend les commandes et les rendez-vous, avec un message affiché sur tout le site.', 'Pauses orders and bookings, with a message across the site.')} onSave={() => s.save({ ...d, until: d.until || null })} onCancel={s.cancel}>
      <div className="space-y-4">
        <Switch checked={!!d.enabled} onChange={(v) => s.set({ enabled: v })} label={t('Boutique en vacances', 'Shop on holiday')} />
        <Field label={t('Date de retour', 'Return date')}><Input type="date" value={d.until ? String(d.until).slice(0, 10) : ''} onChange={(e) => s.set({ until: e.target.value || null })} /></Field>
        <LocalizedInput label={t('Message', 'Message')} multiline rows={3} value={d.message as Localized} onChange={(v) => s.set({ message: v })} />
      </div>
    </EditableSection>
  );
}

// ───────────── SEO ─────────────

export function SeoSection({ base }: { base: Obj | undefined }) {
  const { t } = useI18n();
  const s = useSection('seo', base);
  const d = s.draft;
  const sameAsText = Array.isArray(d.sameAs) ? (d.sameAs as string[]).join('\n') : String(d.sameAs ?? '');
  const isUrl = (v: unknown) => !v || /^https?:\/\/\S+$/i.test(String(v).trim());
  const coord = (v: unknown, max: number) => v === undefined || v === null || v === '' || (Number.isFinite(Number(String(v).replace(',', '.'))) && Math.abs(Number(String(v).replace(',', '.'))) <= max);
  const save = () => {
    const lines = sameAsText.split(/\s+/).map((x) => x.trim()).filter(Boolean);
    if (!isUrl(d.googleProfileUrl) || !isUrl(d.googleReviewUrl) || !lines.every((x) => isUrl(x))) throw new Error(t('Les liens doivent commencer par https://', 'Links must start with https://'));
    if (!coord(d.latitude, 90) || !coord(d.longitude, 180)) throw new Error(t('Latitude ou longitude invalide', 'Invalid latitude or longitude'));
    const delay = d.reviewRequestDelayHours === undefined || d.reviewRequestDelayHours === '' ? 3 : Number(d.reviewRequestDelayHours);
    if (!Number.isInteger(delay) || delay < 1 || delay > 72) throw new Error(t('Le délai d’envoi doit être un nombre entier d’heures entre 1 et 72', 'The delay must be a whole number of hours between 1 and 72'));
    return s.save({
      ...d,
      googleProfileUrl: String(d.googleProfileUrl ?? '').trim(),
      googleReviewUrl: String(d.googleReviewUrl ?? '').trim(),
      googleSiteVerification: String(d.googleSiteVerification ?? '').trim().replace(/^.*content=["']?([\w-]+)["']?.*$/i, '$1'),
      sameAs: lines,
      reviewRequestEnabled: d.reviewRequestEnabled !== false,
      reviewRequestDelayHours: delay,
    });
  };
  return (
    <EditableSection title={t('Référencement (SEO)', 'Search engines (SEO)')} description={t('Titre et description par défaut dans Google et lors d’un partage.', 'Default title and description on Google and when shared.')} onSave={save} onCancel={s.cancel}>
      <div className="space-y-4">
        <LocalizedInput label={t('Titre par défaut', 'Default title')} value={d.defaultTitle as Localized} onChange={(v) => s.set({ defaultTitle: v })} maxLength={70} />
        <LocalizedInput label={t('Description par défaut', 'Default description')} multiline rows={3} value={d.defaultDescription as Localized} onChange={(v) => s.set({ defaultDescription: v })} maxLength={170} />
        <ImageField label={t('Image de partage', 'Share image')} value={d.shareImageUrl} onChange={(v) => s.set({ shareImageUrl: v })} hint={t('Affichée sur WhatsApp, Facebook… Sans image, une carte aux couleurs de la boutique est créée automatiquement.', 'Shown on WhatsApp, Facebook… Without an image, a card in the shop colours is generated.')} />

        <div className="border-t border-line pt-4">
          <p className="mb-3 text-sm font-semibold">{t('Visibilité sur Google', 'Google visibility')}</p>
          <div className="space-y-4">
            <Grid>
              <Field label={t('Lien de la fiche Google', 'Google Business Profile link')} hint={t('Google Maps → votre fiche → Partager → Copier le lien.', 'Google Maps → your profile → Share → Copy link.')}>
                <Input type="url" inputMode="url" value={String(d.googleProfileUrl ?? '')} onChange={(e) => s.set({ googleProfileUrl: e.target.value })} placeholder="https://maps.app.goo.gl/…" />
              </Field>
              <Field label={t('Lien « Laisser un avis »', 'Review link')} hint={t('Fiche Google → Demander des avis → Copier le lien.', 'Google profile → Get more reviews → Copy link.')}>
                <Input type="url" inputMode="url" value={String(d.googleReviewUrl ?? '')} onChange={(e) => s.set({ googleReviewUrl: e.target.value })} placeholder="https://g.page/r/…/review" />
              </Field>
              <Field label={t('Code de validation Search Console', 'Search Console verification code')} hint={t('Search Console → Balise HTML : collez la balise entière ou seulement le code.', 'Search Console → HTML tag: paste the whole tag or just the code.')}>
                <Input value={String(d.googleSiteVerification ?? '')} onChange={(e) => s.set({ googleSiteVerification: e.target.value })} placeholder="xxxxxxxxxxxxxxxxxxxxxxxx" />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label={t('Latitude', 'Latitude')}><Input inputMode="decimal" value={String(d.latitude ?? '')} onChange={(e) => s.set({ latitude: e.target.value })} placeholder="48.9" /></Field>
                <Field label={t('Longitude', 'Longitude')}><Input inputMode="decimal" value={String(d.longitude ?? '')} onChange={(e) => s.set({ longitude: e.target.value })} placeholder="1.8" /></Field>
              </div>
            </Grid>
            <div className="rounded-xl border border-line p-3 space-y-3">
              <Switch
                checked={d.reviewRequestEnabled !== false}
                onChange={(v) => s.set({ reviewRequestEnabled: v })}
                label={t('Demander un avis Google après chaque rendez-vous', 'Ask for a Google review after each appointment')}
                description={t('Un e-mail est envoyé une seule fois par rendez-vous (et au plus une fois par mois à la même cliente), uniquement si le lien « Laisser un avis » ci-dessus est renseigné. Les rendez-vous annulés ou manqués sont ignorés.', 'One e-mail per appointment (and at most one a month to the same customer), only if the review link above is set. Cancelled and no-show appointments are skipped.')}
              />
              {d.reviewRequestEnabled !== false && (
                <Field label={t('Délai d’envoi (heures après la fin du rendez-vous)', 'Delay (hours after the appointment ends)')} hint={t('Entre 1 et 72 h. 3 h : la cliente est encore sous le charme de son rendez-vous.', 'Between 1 and 72 h. 3 h works well.')}>
                  <Input type="number" inputMode="numeric" min={1} max={72} value={String(d.reviewRequestDelayHours ?? 3)} onChange={(e) => s.set({ reviewRequestDelayHours: e.target.value })} />
                </Field>
              )}
            </div>
            <Field label={t('Autres fiches officielles', 'Other official listings')} hint={t('Une adresse par ligne : Reservio, PagesJaunes, HeadSpaMap, Planity… Elles confirment à Google que ces fiches sont bien les vôtres.', 'One link per line: booking sites, directories… They tell Google these listings are yours.')}>
              <Textarea rows={4} value={sameAsText} onChange={(e) => s.set({ sameAs: e.target.value })} placeholder={'https://true-hair-by-dasma.reservio.com\nhttps://www.pagesjaunes.fr/…'} />
            </Field>
          </div>
        </div>
      </div>
    </EditableSection>
  );
}

// ───────────── Général & modules (ADMIN) ─────────────

const TIMEZONES = ['Europe/Paris', 'Europe/Brussels', 'Europe/London', 'Africa/Dakar', 'Africa/Conakry', 'Africa/Abidjan', 'Africa/Casablanca', 'America/Martinique', 'America/Guadeloupe', 'Indian/Reunion', 'America/New_York', 'America/Montreal'];

export function GeneralSection({ tenant }: { tenant: SettingsPayload['tenant'] | undefined }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { isAdmin } = useAuth();
  const [d, setD] = useState({ name: '', defaultLocale: 'fr', locales: ['fr'] as string[], timezone: 'Europe/Paris' });
  useEffect(() => { if (tenant) setD({ name: tenant.name, defaultLocale: tenant.defaultLocale, locales: tenant.locales, timezone: tenant.timezone }); }, [tenant]);
  const toggleLocale = (l: string) => setD((x) => { const has = x.locales.includes(l); const locales = has ? x.locales.filter((y) => y !== l) : [...x.locales, l]; return { ...x, locales: locales.length ? locales : x.locales, defaultLocale: locales.includes(x.defaultLocale) ? x.defaultLocale : locales[0] ?? 'fr' }; });
  return (
    <EditableSection title={t('Général', 'General')} canEdit={isAdmin} onCancel={() => tenant && setD({ name: tenant.name, defaultLocale: tenant.defaultLocale, locales: tenant.locales, timezone: tenant.timezone })}
      onSave={async () => { await api.patch('/admin/settings/general', d); qc.invalidateQueries({ queryKey: ['admin', 'settings'] }); qc.invalidateQueries({ queryKey: ['site-config'] }); }}>
      <div className="space-y-4">
        <Field label={t('Nom de la boutique', 'Shop name')}><Input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} /></Field>
        <Field label={t('Langues du site', 'Site languages')}>
          <div className="flex gap-2">{(['fr', 'en'] as const).map((l) => <button key={l} type="button" onClick={() => toggleLocale(l)} className={cx('rounded-full border px-4 py-1.5 text-sm font-medium transition-colors disabled:opacity-60', d.locales.includes(l) ? 'border-primary bg-primary text-white' : 'border-line')}>{l === 'fr' ? 'Français' : 'English'}</button>)}</div>
        </Field>
        <Grid>
          <Field label={t('Langue par défaut', 'Default language')}><Select value={d.defaultLocale} onChange={(e) => setD({ ...d, defaultLocale: e.target.value })}>{d.locales.map((l) => <option key={l} value={l}>{l === 'fr' ? 'Français' : 'English'}</option>)}</Select></Field>
          <Field label={t('Fuseau horaire', 'Time zone')} hint={t('Détermine les heures du calendrier de rendez-vous.', 'Sets the appointment calendar hours.')}><Select value={d.timezone} onChange={(e) => setD({ ...d, timezone: e.target.value })}>{Array.from(new Set([d.timezone, ...TIMEZONES])).map((z) => <option key={z}>{z}</option>)}</Select></Field>
        </Grid>
      </div>
    </EditableSection>
  );
}

export function ModulesSection({ tenant }: { tenant: SettingsPayload['tenant'] | undefined }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { isAdmin } = useAuth();
  const [m, setM] = useState<Record<string, boolean>>({});
  useEffect(() => { if (tenant) setM(tenant.modules ?? {}); }, [tenant]);
  const items: [string, string, string, string][] = [
    ['shop', 'Boutique en ligne', 'Online shop', 'Produits, panier, commandes et livraison.'],
    ['booking', 'Rendez-vous', 'Appointments', 'Réservation de tresses et acomptes.'],
    ['reviews', 'Avis clientes', 'Customer reviews', 'Les clientes ayant acheté peuvent noter.'],
    ['newsletter', 'Newsletter', 'Newsletter', 'Inscription et envois d’e-mails.'],
    ['blog', 'Blog', 'Blog', 'Articles et conseils.'],
  ];
  return (
    <EditableSection title={t('Fonctionnalités du site', 'Site features')} description={t('Activez uniquement ce dont vous avez besoin : le menu et le site s’adaptent.', 'Enable only what you need: the menu and site adapt.')} canEdit={isAdmin} onCancel={() => tenant && setM(tenant.modules ?? {})}
      onSave={async () => { await api.put('/admin/settings/modules', { modules: m }); qc.invalidateQueries({ queryKey: ['admin', 'settings'] }); qc.invalidateQueries({ queryKey: ['site-config'] }); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        {items.map(([k, fr, en, desc]) => <Switch key={k} checked={!!m[k]} onChange={(v) => setM({ ...m, [k]: v })} label={t(fr, en)} description={desc} />)}
      </div>
    </EditableSection>
  );
}

// ───────────── État des intégrations ─────────────

interface Status { payments: { ok: boolean; webhook: boolean; connect: boolean }; email: { ok: boolean; provider: string }; push: { ok: boolean }; storage: { ok: boolean; driver: string }; photoCutout: { ok: boolean }; googleLogin: { ok: boolean }; checklist: { key: string; done: boolean }[] }

export function StatusPanel() {
  const { t } = useI18n();
  const { data } = useQuery({ queryKey: ['admin', 'settings-status'], queryFn: () => api.get<Status>('/admin/settings/status') });
  if (!data) return null;
  const rows: [string, string, boolean, string][] = [
    ['Paiement par carte (Stripe)', 'Card payments (Stripe)', data.payments.ok, data.payments.ok ? (data.payments.webhook ? 'Actif' : 'Actif, webhook manquant') : 'Clés à renseigner côté serveur'],
    ['Envoi d’e-mails', 'Email sending', data.email.ok, data.email.ok ? data.email.provider : 'Mode test : les e-mails ne partent pas'],
    ['Notifications push', 'Push notifications', data.push.ok, data.push.ok ? 'Actif' : 'Clés VAPID à renseigner'],
    ['Stockage des photos', 'Photo storage', data.storage.ok, data.storage.driver],
    ['Détourage de photo', 'Background removal', data.photoCutout.ok, data.photoCutout.ok ? 'Actif' : 'Clé remove.bg à renseigner'],
    ['Connexion Google', 'Google sign-in', data.googleLogin.ok, data.googleLogin.ok ? 'Actif' : 'Client ID à renseigner'],
  ];
  const labels: Record<string, [string, string]> = { logo: ['Ajouter votre logo', 'Add your logo'], legal: ['Renseigner SIRET et adresse', 'Fill in SIRET and address'], adminEmails: ['Choisir qui reçoit les alertes', 'Choose alert recipients'], payments: ['Brancher le paiement', 'Connect payments'], email: ['Brancher l’envoi d’e-mails', 'Connect email sending'], push: ['Activer les notifications push', 'Enable push notifications'] };
  const done = data.checklist.filter((c) => c.done).length;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="card p-5">
        <h2 className="mb-1 text-lg font-semibold">{t('Mise en route', 'Getting started')}</h2>
        <p className="mb-4 text-sm text-muted">{done}/{data.checklist.length} {t('étapes terminées', 'steps done')}</p>
        <div className="mb-4 h-2 overflow-hidden rounded-full bg-soft"><div className="h-full rounded-full bg-primary transition-all duration-700" style={{ width: `${(done / Math.max(1, data.checklist.length)) * 100}%` }} /></div>
        <ul className="space-y-2">{data.checklist.map((c) => <li key={c.key} className="flex items-center gap-3 text-sm"><span className={cx('grid h-5 w-5 place-items-center rounded-full text-[10px] text-white', c.done ? 'bg-ok' : 'bg-line')}>{c.done ? '✓' : ''}</span><span className={c.done ? 'text-muted line-through' : ''}>{t(...(labels[c.key] ?? [c.key, c.key]))}</span></li>)}</ul>
      </section>
      <section className="card p-5">
        <h2 className="mb-4 text-lg font-semibold">{t('Services connectés', 'Connected services')}</h2>
        <ul className="space-y-3">{rows.map(([fr, en, ok, info]) => <li key={fr} className="flex items-center gap-3 text-sm"><span className={cx('h-2.5 w-2.5 shrink-0 rounded-full', ok ? 'bg-ok' : 'bg-warn')} /><span className="flex-1">{t(fr, en)}</span><span className="text-xs text-muted">{info}</span></li>)}</ul>
      </section>
    </div>
  );
}
