import type { MetadataRoute } from 'next';

const SITE = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '');

export default function sitemap(): MetadataRoute.Sitemap {
  const paths = ['', '/boutique', '/rendez-vous', '/galerie', '/faq', '/contact', '/devenir-revendeur', '/ou-nous-trouver'];
  return paths.map((p) => ({ url: `${SITE}${p}`, changeFrequency: p === '' ? 'weekly' : 'monthly', priority: p === '' ? 1 : 0.7 }));
}
