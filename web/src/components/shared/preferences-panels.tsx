'use client';

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BellRing, Globe, Mail, Moon, Smartphone, Sun } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { currentPushState, disablePush, enablePush, type PushState } from '@/lib/push';
import { useTheme, type ThemePref } from '@/lib/theme';
import type { PublicUser } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { EditableSection } from '@/components/ui/editable-section';
import { SegmentedControl, Switch } from '@/components/ui/form';
import { Section } from '@/components/ui/layout-bits';
import { useToast } from '@/components/ui/toast';

type Channel = { email: boolean; push: boolean };
type Prefs = Record<'orders' | 'appointments' | 'stock' | 'marketing', Channel>;

const EMPTY: Prefs = {
  orders: { email: true, push: true },
  appointments: { email: true, push: true },
  stock: { email: true, push: false },
  marketing: { email: false, push: false },
};

/** Langue et thème : enregistrés sur le profil et appliqués immédiatement après « Enregistrer » */
export function DisplaySection() {
  const { t, locale, setLocale } = useI18n();
  const { pref, setPref } = useTheme();
  const { user, setUser } = useAuth();
  const [lang, setLang] = useState(locale);
  const [theme, setTheme] = useState<ThemePref>(pref);
  useEffect(() => setLang(locale), [locale]);
  useEffect(() => setTheme(pref), [pref]);

  const save = async () => {
    const updated = await api.patch<PublicUser>('/account/profile', { locale: lang, theme });
    setUser(updated);
    setLocale(lang);
    setPref(theme);
  };
  const cancel = () => {
    setLang(locale);
    setTheme(pref);
  };

  return (
    <EditableSection title={t('Affichage', 'Display')} description={t('Langue de l’interface et thème. Le thème clair est utilisé par défaut.', 'Interface language and theme. The light theme is the default.')} onSave={save} onCancel={cancel}>
      <div className="grid gap-6 sm:grid-cols-2">
        <div>
          <p className="label flex items-center gap-1.5">
            <Globe className="h-3.5 w-3.5" />
            {t('Langue', 'Language')}
          </p>
          <SegmentedControl value={lang} onChange={setLang} options={[{ value: 'fr', label: 'Français' }, { value: 'en', label: 'English' }]} />
        </div>
        <div>
          <p className="label flex items-center gap-1.5">
            <Sun className="h-3.5 w-3.5" />
            {t('Thème', 'Theme')}
          </p>
          <SegmentedControl
            value={theme}
            onChange={setTheme}
            options={[
              { value: 'light', label: <span className="flex items-center gap-1.5"><Sun className="h-4 w-4" />{t('Clair', 'Light')}</span> },
              { value: 'dark', label: <span className="flex items-center gap-1.5"><Moon className="h-4 w-4" />{t('Sombre', 'Dark')}</span> },
              { value: 'system', label: t('Auto', 'Auto') },
            ]}
          />
        </div>
      </div>
      {user && <p className="mt-4 text-xs text-muted">{t('Ces choix sont mémorisés sur votre compte, sur tous vos appareils.', 'These choices are saved to your account across all your devices.')}</p>}
    </EditableSection>
  );
}

/** Choix des e-mails et notifications par catégorie */
export function NotificationPrefsSection({ categories }: { categories?: (keyof Prefs)[] }) {
  const { t } = useI18n();
  const { data, refetch } = useQuery({ queryKey: ['account', 'preferences'], queryFn: () => api.get<Prefs>('/account/preferences') });
  const [prefs, setPrefs] = useState<Prefs>(EMPTY);
  useEffect(() => data && setPrefs({ ...EMPTY, ...data }), [data]);

  const rows: { key: keyof Prefs; label: string; hint: string }[] = [
    { key: 'orders', label: t('Commandes et livraisons', 'Orders and deliveries'), hint: t('Confirmation, expédition, numéro de suivi', 'Confirmation, shipping, tracking number') },
    { key: 'appointments', label: t('Rendez-vous', 'Appointments'), hint: t('Confirmation, rappels, modifications', 'Confirmation, reminders, changes') },
    { key: 'stock', label: t('Alertes de stock', 'Stock alerts'), hint: t('Produit de nouveau disponible', 'Product back in stock') },
    { key: 'marketing', label: t('Actualités et offres', 'News and offers'), hint: t('Nouveautés, promotions, conseils', 'New arrivals, promotions, tips') },
  ];
  const visible = categories ? rows.filter((r) => categories.includes(r.key)) : rows;
  const set = (key: keyof Prefs, ch: keyof Channel, v: boolean) => setPrefs((p) => ({ ...p, [key]: { ...p[key], [ch]: v } }));

  const save = async () => {
    await api.put('/account/preferences', prefs);
    await api.patch('/account/profile', { marketingConsent: prefs.marketing.email });
    await refetch();
  };

  return (
    <EditableSection title={t('Notifications', 'Notifications')} description={t('Choisissez comment être prévenue.', 'Choose how you want to be notified.')} onSave={save} onCancel={() => data && setPrefs({ ...EMPTY, ...data })}>
      <div className="hidden grid-cols-[1fr_80px_80px] gap-4 border-b border-line pb-2 text-xs font-medium uppercase tracking-wide text-muted sm:grid">
        <span />
        <span className="flex items-center justify-center gap-1.5"><Mail className="h-3.5 w-3.5" />E-mail</span>
        <span className="flex items-center justify-center gap-1.5"><Smartphone className="h-3.5 w-3.5" />Push</span>
      </div>
      <ul className="divide-y divide-line">
        {visible.map((r) => (
          <li key={r.key} className="grid gap-3 py-4 sm:grid-cols-[1fr_80px_80px] sm:items-center sm:gap-4">
            <div>
              <p className="text-sm font-medium">{r.label}</p>
              <p className="text-xs text-muted">{r.hint}</p>
            </div>
            <div className="flex items-center justify-between sm:justify-center">
              <span className="text-xs text-muted sm:hidden">E-mail</span>
              <Switch checked={prefs[r.key].email} onChange={(v) => set(r.key, 'email', v)} />
            </div>
            <div className="flex items-center justify-between sm:justify-center">
              <span className="text-xs text-muted sm:hidden">Push</span>
              <Switch checked={prefs[r.key].push} onChange={(v) => set(r.key, 'push', v)} />
            </div>
          </li>
        ))}
      </ul>
    </EditableSection>
  );
}

/** Activation des notifications push sur cet appareil */
export function PushSection() {
  const { t } = useI18n();
  const toast = useToast();
  const [state, setState] = useState<PushState | 'loading'>('loading');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    currentPushState().then(setState);
  }, []);

  const toggle = async () => {
    setBusy(true);
    try {
      if (state === 'on') await disablePush();
      else await enablePush();
      setState(await currentPushState());
    } catch (e) {
      toast.error(errorMessage(e));
      setState(await currentPushState());
    } finally {
      setBusy(false);
    }
  };

  const text: Record<string, string> = {
    unsupported: t("Ce navigateur ne gère pas les notifications push. Sur iPhone, ajoutez d'abord le site à l'écran d'accueil.", 'This browser does not support push notifications. On iPhone, add the site to your home screen first.'),
    denied: t('Les notifications sont bloquées dans les réglages du navigateur pour ce site.', 'Notifications are blocked in your browser settings for this site.'),
    off: t("Recevez un message instantané dès qu'un colis part ou qu'un rendez-vous est confirmé.", 'Get an instant message when a parcel ships or an appointment is confirmed.'),
    on: t('Les notifications sont activées sur cet appareil.', 'Notifications are enabled on this device.'),
    unavailable: '',
    loading: '',
  };

  return (
    <Section title={t('Notifications sur cet appareil', 'Notifications on this device')} description={text[state]}>
      {(state === 'off' || state === 'on') && (
        <Button icon={BellRing} variant={state === 'on' ? 'outline' : 'primary'} loading={busy} onClick={toggle}>
          {state === 'on' ? t('Désactiver sur cet appareil', 'Disable on this device') : t('Activer les notifications', 'Enable notifications')}
        </Button>
      )}
    </Section>
  );
}
