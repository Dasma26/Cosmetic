'use client';

import { DisplaySection, NotificationPrefsSection, PushSection } from '@/components/shared/preferences-panels';
import { PageHeader } from '@/components/ui/layout-bits';
import { useI18n } from '@/lib/i18n';

export default function PreferencesPage() {
  const { t } = useI18n();
  return (
    <>
      <PageHeader title={t('Préférences', 'Preferences')} description={t('Langue, thème et notifications.', 'Language, theme and notifications.')} />
      <div className="space-y-6">
        <DisplaySection />
        <NotificationPrefsSection />
        <PushSection />
      </div>
    </>
  );
}
