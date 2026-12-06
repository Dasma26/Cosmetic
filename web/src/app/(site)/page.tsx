'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import type { SitePage } from '@/lib/shop-types';
import { ErrorState, PageLoader } from '@/components/ui/feedback';
import { BlockRenderer } from '@/components/site/blocks';
import { usePageMeta } from '@/components/site/use-page-meta';

/** Accueil public : blocs composés dans l'administration (Contenu › Pages) */
export default function HomePage() {
  const { locale } = useI18n();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['site-home', locale], queryFn: () => api.get<SitePage>('/site/home') });
  usePageMeta(data?.seo?.title || undefined, data?.seo?.description || undefined);
  if (isLoading) return <PageLoader />;
  if (isError || !data) return <div className="mx-auto max-w-xl px-4 py-20"><ErrorState onRetry={() => refetch()} /></div>;
  return <BlockRenderer blocks={data.blocks} />;
}
