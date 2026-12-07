'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import { Activity, Bell, Building2, CalendarClock, Palette, Search, Share2, ShoppingBag } from 'lucide-react';
import { useI18n } from '@/lib/i18n';
import { ErrorState, PageLoader } from '@/components/ui/feedback';
import { PageHeader, Tabs } from '@/components/ui/layout-bits';
import { SocialsSection } from '@/components/admin/socials-section';
import { BookingSection, BrandingSection, CheckoutSection, GeneralSection, ModulesSection, NotificationsSection, SeoSection, ShopSection, StatusPanel, TaxSection, ThemeSection, VacationSection, useSettings } from '@/components/admin/settings-sections';

type Tab = 'shop' | 'social' | 'look' | 'sales' | 'booking' | 'alerts' | 'seo' | 'status';

export default function SettingsPage() {
  const { t } = useI18n();
  const [tab, setTab] = useState<Tab>('shop');
  const { data, isLoading, isError, refetch } = useSettings();
  if (isError) return <ErrorState onRetry={() => refetch()} />;
  if (isLoading || !data) return <PageLoader />;
  const s = data.settings;
  return (
    <>
      <PageHeader title={t('Réglages', 'Settings')} description={t('Chaque fiche reste verrouillée jusqu’au clic sur « Modifier », pour éviter les erreurs.', 'Each card stays locked until you press “Edit”, to avoid mistakes.')} />
      <Tabs value={tab} onChange={setTab} tabs={[
        { key: 'shop', label: t('Boutique', 'Shop'), icon: Building2 },
        { key: 'social', label: t('Réseaux sociaux', 'Social'), icon: Share2 },
        { key: 'look', label: t('Apparence', 'Look'), icon: Palette },
        { key: 'sales', label: t('Ventes', 'Sales'), icon: ShoppingBag },
        { key: 'booking', label: t('Rendez-vous', 'Appointments'), icon: CalendarClock },
        { key: 'alerts', label: t('Alertes', 'Alerts'), icon: Bell },
        { key: 'seo', label: 'SEO', icon: Search },
        { key: 'status', label: t('État', 'Status'), icon: Activity },
      ]} />
      <motion.div key={tab} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mt-5 space-y-6">
        {tab === 'shop' && (<><GeneralSection tenant={data.tenant} /><ShopSection base={s.shop} /><ModulesSection tenant={data.tenant} /></>)}
        {tab === 'social' && <SocialsSection base={s.shop} />}
        {tab === 'look' && (<><BrandingSection base={s.branding} /><ThemeSection base={s.theme} defaults={data.defaults.theme} /></>)}
        {tab === 'sales' && (<><CheckoutSection base={s.checkout} /><TaxSection base={s.tax} /></>)}
        {tab === 'booking' && <BookingSection base={s.booking} />}
        {tab === 'alerts' && (<><NotificationsSection base={s.notifications} /><VacationSection base={s.vacation} /></>)}
        {tab === 'seo' && <SeoSection base={s.seo} />}
        {tab === 'status' && <StatusPanel />}
      </motion.div>
    </>
  );
}
