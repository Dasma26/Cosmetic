'use client';

import { useState } from 'react';
import { FileText, HelpCircle, Image as ImageIcon, Megaphone, Menu } from 'lucide-react';
import { useI18n } from '@/lib/i18n';
import { PageHeader, Tabs } from '@/components/ui/layout-bits';
import { BannersPanel, FaqPanel, GalleryPanel, MenusPanel, PagesPanel } from '@/components/admin/content-panels';

type Tab = 'pages' | 'menus' | 'faq' | 'banners' | 'gallery';

export default function ContentPage() {
  const { t } = useI18n();
  const [tab, setTab] = useState<Tab>('pages');
  return (
    <>
      <PageHeader title={t('Contenu du site', 'Site content')} description={t('Pages, menus, FAQ, bandeaux et galerie : tout se modifie ici, sans toucher au code.', 'Pages, menus, FAQ, banners and gallery: edit everything here, no code needed.')} />
      <Tabs value={tab} onChange={setTab} tabs={[
        { key: 'pages', label: t('Pages', 'Pages'), icon: FileText },
        { key: 'menus', label: t('Menus', 'Menus'), icon: Menu },
        { key: 'faq', label: 'FAQ', icon: HelpCircle },
        { key: 'banners', label: t('Bandeaux', 'Banners'), icon: Megaphone },
        { key: 'gallery', label: t('Galerie', 'Gallery'), icon: ImageIcon },
      ]} />
      <div className="mt-5">
        {tab === 'pages' && <PagesPanel />}
        {tab === 'menus' && <MenusPanel />}
        {tab === 'faq' && <FaqPanel />}
        {tab === 'banners' && <BannersPanel />}
        {tab === 'gallery' && <GalleryPanel />}
      </div>
    </>
  );
}
