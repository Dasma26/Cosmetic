import type { Metadata } from 'next';
import { JsonLd } from '@/components/seo/json-ld';
import { ProductView } from '@/components/site/product-view';
import type { ProductDetail } from '@/lib/shop-types';
import { breadcrumbJsonLd, pageMetadata, productJsonLd } from '@/lib/seo';
import { L, clip, fetchApi, stripHtml } from '@/lib/seo-data';

export const revalidate = 300;

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const r = await fetchApi<ProductDetail>(`/catalog/products/${encodeURIComponent(slug)}`);
  const p = r.data;
  if (!p) return pageMetadata({ title: 'Produit', path: `/boutique/${slug}`, noindex: r.status === 404 });
  const description = L(p.seo?.description) || stripHtml(L(p.shortDescription)) || clip(stripHtml(L(p.description)));
  return pageMetadata({ title: L(p.seo?.title) || L(p.name), description, path: `/boutique/${p.slug}`, image: p.images[0]?.jpegUrl ?? p.images[0]?.url });
}

export default async function ProductPage({ params }: Params) {
  const { slug } = await params;
  // Ne bloque jamais l'affichage : si l'API tarde, la page cliente se charge seule
  const { data: p } = await fetchApi<ProductDetail>(`/catalog/products/${encodeURIComponent(slug)}`);
  return (
    <>
      {p && <JsonLd data={[productJsonLd(p), breadcrumbJsonLd([{ name: 'Accueil', path: '/' }, { name: 'Boutique', path: '/boutique' }, { name: L(p.name), path: `/boutique/${p.slug}` }])]} />}
      <ProductView slug={slug} />
    </>
  );
}
