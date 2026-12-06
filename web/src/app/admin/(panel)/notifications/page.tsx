'use client';

import { NotificationsPanel } from '@/components/shared/notifications-panel';
import { PageHeader } from '@/components/ui/layout-bits';
import { useI18n } from '@/lib/i18n';

export default function AdminNotificationsPage() {
  const { t } = useI18n();
  return (
    <>
      <PageHeader title="Notifications" description={t('Nouvelles commandes, rendez-vous, stock bas, avis et messages.', 'New orders, appointments, low stock, reviews and messages.')} />
      <NotificationsPanel />
    </>
  );
}
