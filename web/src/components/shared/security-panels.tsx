'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { AnimatePresence, motion } from 'framer-motion';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Cloud, Fingerprint, LogOut, Pencil, Plus, ScanFace, ShieldCheck, ShieldOff, Trash2, X } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDate, relativeTime } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import {
  biometricLabel,
  createPasskey,
  dismissPasskeyNudge,
  hasBiometrics,
  isPasskeyCancel,
  passkeyErrorMessage,
  passkeyNudgeDismissed,
  passkeysSupported,
  readRememberedLogin,
  rememberLogin,
  signalAcceptedCredentials,
  type PasskeyInfo,
} from '@/lib/passkey';
import { Badge } from '@/components/ui/feedback';
import { Button } from '@/components/ui/button';
import { EditableSection } from '@/components/ui/editable-section';
import { Field, PASSWORD_RULE, PasswordInput, PasswordStrength } from '@/components/ui/form';
import { Modal, useConfirm } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';
import { Section } from '@/components/ui/layout-bits';

/** Changement de mot de passe (fiche fermée jusqu'à « Modifier ») */
export function PasswordSection() {
  const { t } = useI18n();
  const { user } = useAuth();
  const [f, setF] = useState({ current: '', next: '', confirm: '' });
  const reset = () => setF({ current: '', next: '', confirm: '' });

  const save = async () => {
    if (!PASSWORD_RULE.test(f.next)) throw new Error(t('Le mot de passe doit contenir au moins 8 caractères, une majuscule, une minuscule et un chiffre.', 'The password needs at least 8 characters, one uppercase, one lowercase and one digit.'));
    if (f.next !== f.confirm) throw new Error(t('Les deux mots de passe ne correspondent pas.', 'The two passwords do not match.'));
    await api.post('/auth/change-password', { currentPassword: f.current, newPassword: f.next });
    reset();
  };

  if (user && !user.hasPassword) {
    const via = [user.hasGoogle && 'Google', user.hasApple && 'Apple'].filter(Boolean).join(t(' et ', ' and '));
    return (
      <Section title={t('Mot de passe', 'Password')}>
        <p className="text-sm text-muted">
          {via ? t(`Votre compte se connecte avec ${via}.`, `Your account signs in with ${via}.`) : t("Votre compte n'a pas encore de mot de passe.", 'Your account has no password yet.')}{' '}
          {t('Pour en définir un, utilisez « Mot de passe oublié » sur la page de connexion.', 'To set one, use “Forgot password” on the sign-in page.')}
        </p>
      </Section>
    );
  }

  return (
    <EditableSection title={t('Mot de passe', 'Password')} description={t('Changez-le régulièrement et ne le réutilisez pas ailleurs.', 'Change it regularly and never reuse it elsewhere.')} onSave={save} onCancel={reset} successMessage={t('Mot de passe modifié', 'Password changed')}>
      <div className="grid max-w-md gap-4">
        <Field label={t('Mot de passe actuel', 'Current password')}>
          <PasswordInput autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} />
        </Field>
        <Field label={t('Nouveau mot de passe', 'New password')}>
          <PasswordInput autoComplete="new-password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} />
          {f.next && <PasswordStrength value={f.next} />}
        </Field>
        <Field label={t('Confirmer', 'Confirm')}>
          <PasswordInput autoComplete="new-password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} />
        </Field>
      </div>
    </EditableSection>
  );
}

interface TwoFactorSetup {
  secret: string;
  otpauthUrl: string;
  qrCodeDataUrl: string;
}

/** Activation / désactivation de la double authentification (application TOTP) */
export function TwoFactorSection() {
  const { t } = useI18n();
  const { user, reload } = useAuth();
  const toast = useToast();
  const [setup, setSetup] = useState<TwoFactorSetup | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [disableOpen, setDisableOpen] = useState(false);
  const enabled = !!user?.twoFactorEnabled;

  const start = async () => {
    setBusy(true);
    try {
      setSetup(await api.post<TwoFactorSetup>('/auth/2fa/setup'));
      setCode('');
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };
  const confirmEnable = async () => {
    setBusy(true);
    try {
      await api.post('/auth/2fa/enable', { code });
      await reload();
      setSetup(null);
      toast.success(t('Double authentification activée', 'Two-factor authentication enabled'));
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
      setCode('');
    }
  };
  const confirmDisable = async () => {
    setBusy(true);
    try {
      await api.post('/auth/2fa/disable', { code });
      await reload();
      setDisableOpen(false);
      toast.success(t('Double authentification désactivée', 'Two-factor authentication disabled'));
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
      setCode('');
    }
  };

  return (
    <Section
      title={t('Double authentification', 'Two-factor authentication')}
      description={t("Un code à 6 chiffres, généré par votre téléphone, est demandé à chaque connexion.", 'A 6-digit code from your phone is required at each sign-in.')}
      actions={enabled ? <Badge tone="success"><ShieldCheck className="h-3.5 w-3.5" />{t('Activée', 'Enabled')}</Badge> : <Badge tone="neutral"><ShieldOff className="h-3.5 w-3.5" />{t('Désactivée', 'Disabled')}</Badge>}
    >
      {enabled ? (
        <Button variant="outline" onClick={() => { setCode(''); setDisableOpen(true); }}>
          {t('Désactiver', 'Disable')}
        </Button>
      ) : setup ? (
        <div className="grid gap-6 sm:grid-cols-[auto_1fr]">
          <Image src={setup.qrCodeDataUrl} alt="QR code" width={192} height={192} unoptimized className="mx-auto rounded-2xl border border-line bg-white p-2" />
          <div className="space-y-4">
            <ol className="list-decimal space-y-1.5 pl-5 text-sm text-muted">
              <li>{t("Ouvrez Google Authenticator, Microsoft Authenticator ou Authy.", 'Open Google Authenticator, Microsoft Authenticator or Authy.')}</li>
              <li>{t('Scannez ce QR code (ou saisissez la clé ci-dessous).', 'Scan this QR code (or enter the key below).')}</li>
              <li>{t('Saisissez le code à 6 chiffres affiché.', 'Enter the 6-digit code shown.')}</li>
            </ol>
            <p className="break-all rounded-xl bg-soft px-3 py-2 font-mono text-xs">{setup.secret}</p>
            <div className="flex flex-wrap gap-2">
              <input className="input max-w-40 text-center font-mono text-lg tracking-[0.35em]" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} placeholder="······" />
              <Button loading={busy} disabled={code.length !== 6} onClick={confirmEnable}>
                {t('Activer', 'Enable')}
              </Button>
              <Button variant="ghost" onClick={() => setSetup(null)}>
                {t('Annuler', 'Cancel')}
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <Button icon={ShieldCheck} loading={busy} onClick={start}>
          {t('Activer la double authentification', 'Enable two-factor authentication')}
        </Button>
      )}

      <Modal
        open={disableOpen}
        onClose={() => setDisableOpen(false)}
        size="sm"
        title={t('Désactiver la double authentification', 'Disable two-factor authentication')}
        description={t('Saisissez un code actuel pour confirmer.', 'Enter a current code to confirm.')}
        footer={
          <>
            <Button variant="outline" onClick={() => setDisableOpen(false)}>
              {t('Annuler', 'Cancel')}
            </Button>
            <Button variant="danger" loading={busy} disabled={code.length !== 6} onClick={confirmDisable}>
              {t('Désactiver', 'Disable')}
            </Button>
          </>
        }
      >
        <input className="input text-center font-mono text-2xl tracking-[0.5em]" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} placeholder="······" autoFocus />
      </Modal>
    </Section>
  );
}

/** Déconnexion de tous les appareils */
export function SessionsSection({ loginPath }: { loginPath: string }) {
  const { t } = useI18n();
  const { logout } = useAuth();
  const router = useRouter();
  const confirm = useConfirm();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const run = async () => {
    if (!(await confirm({ title: t('Se déconnecter partout ?', 'Sign out everywhere?'), message: t('Tous vos appareils (y compris celui-ci) seront déconnectés.', 'All your devices (including this one) will be signed out.'), confirmLabel: t('Se déconnecter partout', 'Sign out everywhere') }))) return;
    setBusy(true);
    try {
      await api.post('/auth/logout-all');
      await logout();
      router.replace(loginPath);
    } catch (e) {
      toast.error(errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <Section title={t('Sessions', 'Sessions')} description={t('Un doute sur un appareil ? Déconnectez tout en un clic.', 'Unsure about a device? Sign out of everything in one click.')}>
      <Button variant="outline" icon={LogOut} loading={busy} onClick={run}>
        {t('Me déconnecter de tous les appareils', 'Sign out of all devices')}
      </Button>
    </Section>
  );
}

// ─── Clés d'accès (Face ID, empreinte) ──────────────────────────────────────

const PASSKEYS_KEY = ['auth', 'passkeys'];

/** Liste des clés d'accès du compte, avec création, renommage et suppression */
export function PasskeysSection() {
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [supported, setSupported] = useState(true);
  const [label, setLabel] = useState('Face ID');
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const list = useQuery({ queryKey: PASSKEYS_KEY, queryFn: () => api.get<PasskeyInfo[]>('/auth/passkeys') });

  useEffect(() => {
    setSupported(passkeysSupported());
    setLabel(biometricLabel(locale));
  }, [locale]);

  const add = async () => {
    setCreating(true);
    try {
      await createPasskey();
      await qc.invalidateQueries({ queryKey: PASSKEYS_KEY });
      if (user) {
        const audience = user.role === 'CUSTOMER' ? 'customer' : 'admin';
        const r = readRememberedLogin(audience);
        rememberLogin(audience, { email: user.email, firstName: user.firstName, method: r?.method ?? 'password', hasPasskey: true });
      }
      toast.success(t(`${label} activé sur cet appareil`, `${label} enabled on this device`));
    } catch (e) {
      if (!isPasskeyCancel(e)) toast.error(passkeyErrorMessage(e, t));
    } finally {
      setCreating(false);
    }
  };

  const rename = async () => {
    if (!editing?.name.trim()) return;
    try {
      await api.patch(`/auth/passkeys/${editing.id}`, { name: editing.name.trim() });
      setEditing(null);
      await qc.invalidateQueries({ queryKey: PASSKEYS_KEY });
    } catch (e) {
      toast.error(e);
    }
  };

  const remove = async (p: PasskeyInfo) => {
    if (!(await confirm({ title: t('Supprimer cette clé ?', 'Remove this passkey?'), message: t(`« ${p.name} » ne pourra plus servir à se connecter. Le mot de passe reste valable.`, `“${p.name}” will no longer work for sign-in. Your password still works.`), confirmLabel: t('Supprimer', 'Remove'), danger: true }))) return;
    try {
      const res = await api.del<{ remainingCredentialIds: string[] }>(`/auth/passkeys/${p.id}`);
      if (user) signalAcceptedCredentials(user.id, res.remainingCredentialIds ?? []);
      await qc.invalidateQueries({ queryKey: PASSKEYS_KEY });
      toast.success(t('Clé supprimée', 'Passkey removed'));
    } catch (e) {
      toast.error(e);
    }
  };

  const keys = list.data ?? [];
  const Icon = label === 'Face ID' ? ScanFace : Fingerprint;

  return (
    <Section
      title={t("Clés d'accès (Face ID, empreinte)", 'Passkeys (Face ID, fingerprint)')}
      description={t('Connectez-vous sans mot de passe, avec le visage, l’empreinte ou le code de votre appareil. Rien ne quitte votre téléphone et un faux site ne peut pas s’en servir.', 'Sign in without a password using your face, fingerprint or device code. Nothing leaves your phone and a fake site cannot use it.')}
      actions={keys.length ? <Badge tone="success"><ShieldCheck className="h-3.5 w-3.5" />{keys.length}</Badge> : undefined}
    >
      <div className="space-y-3">
        <AnimatePresence initial={false}>
          {keys.map((p) => (
            <motion.div key={p.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} className="flex items-center gap-3 rounded-2xl border border-line p-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
                <Fingerprint className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                {editing?.id === p.id ? (
                  <form onSubmit={(e) => { e.preventDefault(); void rename(); }} className="flex items-center gap-1.5">
                    <input className="input h-9 py-1 text-sm" value={editing.name} maxLength={60} autoFocus onChange={(e) => setEditing({ id: p.id, name: e.target.value })} />
                    <button type="submit" className="btn btn-ghost btn-icon" aria-label={t('Enregistrer', 'Save')}><Check className="h-4 w-4" /></button>
                    <button type="button" className="btn btn-ghost btn-icon" onClick={() => setEditing(null)} aria-label={t('Annuler', 'Cancel')}><X className="h-4 w-4" /></button>
                  </form>
                ) : (
                  <>
                    <p className="flex items-center gap-1.5 truncate text-sm font-medium">
                      {p.name}
                      {p.backedUp && <Cloud className="h-3.5 w-3.5 shrink-0 text-muted" aria-label={t('Synchronisée sur vos appareils', 'Synced across your devices')} />}
                    </p>
                    <p className="truncate text-xs text-muted">
                      {t('Ajoutée le', 'Added')} {formatDate(p.createdAt, locale)} · {p.lastUsedAt ? t(`utilisée ${relativeTime(p.lastUsedAt, locale)}`, `used ${relativeTime(p.lastUsedAt, locale)}`) : t('jamais utilisée', 'never used')}
                    </p>
                  </>
                )}
              </div>
              {editing?.id !== p.id && (
                <div className="flex shrink-0">
                  <button type="button" className="btn btn-ghost btn-icon" onClick={() => setEditing({ id: p.id, name: p.name })} aria-label={t('Renommer', 'Rename')}><Pencil className="h-4 w-4" /></button>
                  <button type="button" className="btn btn-ghost btn-icon text-bad" onClick={() => remove(p)} aria-label={t('Supprimer', 'Remove')}><Trash2 className="h-4 w-4" /></button>
                </div>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
        {supported ? (
          <Button icon={keys.length ? Plus : Icon} variant={keys.length ? 'outline' : 'primary'} loading={creating} onClick={add}>
            {keys.length ? t('Ajouter cet appareil', 'Add this device') : t(`Activer ${label}`, `Enable ${label}`)}
          </Button>
        ) : (
          <p className="text-sm text-muted">{t("Ce navigateur ne gère pas les clés d'accès. Essayez depuis Safari, Chrome ou Edge à jour.", 'This browser does not support passkeys. Try an up-to-date Safari, Chrome or Edge.')}</p>
        )}
      </div>
    </Section>
  );
}

/**
 * Invitation discrète (une fois tous les 60 jours au plus) à activer Face ID / l'empreinte,
 * seulement si l'appareil a un capteur et que le compte n'a encore aucune clé.
 */
export function PasskeyNudge() {
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [eligible, setEligible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [label, setLabel] = useState('Face ID');
  const list = useQuery({ queryKey: PASSKEYS_KEY, queryFn: () => api.get<PasskeyInfo[]>('/auth/passkeys'), enabled: eligible });

  useEffect(() => {
    if (!user || passkeyNudgeDismissed(user.id)) return;
    setLabel(biometricLabel(locale));
    hasBiometrics().then(setEligible);
  }, [user, locale]);

  const show = eligible && list.isSuccess && list.data.length === 0;
  const dismiss = () => {
    if (user) dismissPasskeyNudge(user.id);
    setEligible(false);
  };
  const enable = async () => {
    setBusy(true);
    try {
      await createPasskey();
      if (user) {
        const audience = user.role === 'CUSTOMER' ? 'customer' : 'admin';
        rememberLogin(audience, { email: user.email, firstName: user.firstName, method: readRememberedLogin(audience)?.method ?? 'password', hasPasskey: true });
      }
      await qc.invalidateQueries({ queryKey: PASSKEYS_KEY });
      toast.success(t(`${label} activé : plus besoin de mot de passe sur cet appareil.`, `${label} enabled: no more password on this device.`));
    } catch (e) {
      if (!isPasskeyCancel(e)) toast.error(passkeyErrorMessage(e, t));
    } finally {
      setBusy(false);
    }
  };
  const Icon = label === 'Face ID' ? ScanFace : Fingerprint;

  return (
    <AnimatePresence>
      {show && (
        <motion.div initial={{ opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, height: 0, marginTop: 0 }} className="card relative flex items-center gap-4 overflow-hidden p-4">
          <motion.span
            className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-primary text-on-primary"
            animate={{ scale: [1, 1.06, 1] }}
            transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
          >
            <Icon className="h-6 w-6" />
          </motion.span>
          <div className="min-w-0 flex-1">
            <p className="font-medium">{t(`Connexion rapide avec ${label}`, `Quick sign-in with ${label}`)}</p>
            <p className="text-sm text-muted">{t('Plus besoin de mot de passe sur cet appareil. Plus simple et plus sûr.', 'No more password on this device. Simpler and safer.')}</p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <Button size="sm" loading={busy} onClick={enable}>
                {t('Activer', 'Enable')}
              </Button>
              <Button size="sm" variant="ghost" onClick={dismiss}>
                {t('Plus tard', 'Later')}
              </Button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
