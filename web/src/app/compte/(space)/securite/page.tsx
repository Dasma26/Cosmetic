'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Download, Trash2 } from 'lucide-react';
import { api, downloadFile } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { forgetRememberedLogin } from '@/lib/passkey';
import { useI18n } from '@/lib/i18n';
import { PasskeysSection, PasswordSection, SessionsSection, TwoFactorSection } from '@/components/shared/security-panels';
import { Button } from '@/components/ui/button';
import { Field, Input, PasswordInput } from '@/components/ui/form';
import { PageHeader, Section } from '@/components/ui/layout-bits';
import { Modal } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';

export default function SecurityPage() {
  const { t } = useI18n();
  const { user, logout } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [exporting, setExporting] = useState(false);
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [word, setWord] = useState('');
  const [deleting, setDeleting] = useState(false);
  const keyword = t('SUPPRIMER', 'DELETE');

  const exportData = async () => {
    setExporting(true);
    try {
      await downloadFile('/account/export', 'mes-donnees.json');
    } catch (e) {
      toast.error(e);
    } finally {
      setExporting(false);
    }
  };

  const deleteAccount = async () => {
    setDeleting(true);
    try {
      await api.post('/account/delete', { password: user?.hasPassword ? password : undefined });
      forgetRememberedLogin('customer'); // le compte n'existe plus : on ne le propose plus sur cet appareil
      await logout();
      router.replace('/connexion');
    } catch (e) {
      toast.error(e);
      setDeleting(false);
    }
  };

  return (
    <>
      <PageHeader title={t('Sécurité & données', 'Security & data')} description={t('Protégez votre compte et gardez la maîtrise de vos données.', 'Protect your account and stay in control of your data.')} />
      <div className="space-y-6">
        <PasskeysSection />
        <PasswordSection />
        <TwoFactorSection />
        <SessionsSection loginPath="/connexion" />

        <Section title={t('Mes données personnelles', 'My personal data')} description={t('Conformément au RGPD, vous pouvez récupérer ou supprimer vos données.', 'Under GDPR you can download or delete your data.')}>
          <div className="flex flex-wrap gap-3">
            <Button variant="outline" icon={Download} loading={exporting} onClick={exportData}>
              {t('Télécharger mes données', 'Download my data')}
            </Button>
            <Button variant="outline" className="text-bad" icon={Trash2} onClick={() => setOpen(true)}>
              {t('Supprimer mon compte', 'Delete my account')}
            </Button>
          </div>
        </Section>
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={t('Supprimer définitivement mon compte', 'Permanently delete my account')}
        description={t('Vos informations personnelles seront anonymisées. Les factures sont conservées pour obligation légale. Cette action est irréversible.', 'Your personal details will be anonymised. Invoices are kept for legal reasons. This cannot be undone.')}
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)}>
              {t('Annuler', 'Cancel')}
            </Button>
            <Button variant="danger" loading={deleting} disabled={word !== keyword || (!!user?.hasPassword && !password)} onClick={deleteAccount}>
              {t('Supprimer mon compte', 'Delete my account')}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {user?.hasPassword && (
            <Field label={t('Votre mot de passe', 'Your password')}>
              <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
            </Field>
          )}
          <Field label={t(`Tapez ${keyword} pour confirmer`, `Type ${keyword} to confirm`)}>
            <Input value={word} onChange={(e) => setWord(e.target.value)} placeholder={keyword} />
          </Field>
        </div>
      </Modal>
    </>
  );
}
