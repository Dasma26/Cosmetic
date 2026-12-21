import type { Metadata } from 'next';
import { ContentPage } from '@/components/site/content-pages';
import { pageMetadata } from '@/lib/seo';
import { L, fetchApi } from '@/lib/seo-data';

export const revalidate = 300;

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const r = await fetchApi<{ title?: unknown; seo?: { title?: unknown; description?: unknown } | null }>(`/site/pages/${encodeURIComponent(slug)}`);
  // 404 = page qui n'existe pas : jamais dans Google. API injoignable (0) : on ne décide rien
  if (!r.data) return pageMetadata({ title: 'Page', path: `/${slug}`, noindex: r.status === 404 });
  return pageMetadata({ title: L(r.data.seo?.title) || L(r.data.title), description: L(r.data.seo?.description) || undefined, path: `/${slug}` });
}

export default async function Page({ params }: Params) {
  const { slug } = await params;
  return <ContentPage slug={slug} />;
}
