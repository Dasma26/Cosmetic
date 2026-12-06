'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { ShieldCheck, ShieldOff, LogOut } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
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
    return (
      <Section title={t('Mot de passe', 'Password')}>
        <p className="text-sm text-muted">{t('Votre compte est relié à Google. Pour définir un mot de passe, utilisez « Mot de passe oublié » sur la page de connexion.', 'Your account is linked to Google. To set a password, use “Forgot password” on the sign-in page.')}</p>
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
