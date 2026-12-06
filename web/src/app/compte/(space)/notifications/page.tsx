'use client';

import { NotificationsPanel } from '@/components/shared/notifications-panel';
import { PageHeader } from '@/components/ui/layout-bits';
import { useI18n } from '@/lib/i18n';

export default function NotificationsPage() {
  const { t } = useI18n();
  return (
    <>
      <PageHeader title="Notifications" description={t('Commandes, rendez-vous et alertes de la boutique.', 'Orders, appointments and shop alerts.')} />
      <NotificationsPanel />
    </>
  );
}
