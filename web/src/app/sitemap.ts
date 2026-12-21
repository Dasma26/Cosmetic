import type { MetadataRoute } from 'next';
import { SITE_URL, fetchApi } from '@/lib/seo-data';

export const revalidate = 3600;

interface Entry {
  path: string;
  updatedAt: string;
}

/**
 * Plan du site envoyé à Google : toutes les pages publiques réelles (accueil, pages de contenu, catégories,
 * produits, prestations) avec leur date de mise à jour. La liste vient de l'API : une nouvelle prestation
 * ou un nouveau produit y apparaît seul, sans toucher au code.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { data } = await fetchApi<{ entries: Entry[] }>('/site/sitemap', 600);
  const entries = data?.entries ?? [];
  const fixed = ['/', '/salon', '/rendez-vous', '/boutique', '/galerie', '/faq', '/contact'];
  const seen = new Set<string>();
  const out: MetadataRoute.Sitemap = [];
  const add = (path: string, lastModified: Date | undefined, changeFrequency: 'daily' | 'weekly' | 'monthly', priority: number) => {
    const clean = path === '/' ? '' : path.replace(/\/$/, '');
    if (seen.has(clean)) return;
    seen.add(clean);
    out.push({ url: `${SITE_URL}${clean}`, ...(lastModified ? { lastModified } : {}), changeFrequency, priority });
  };
  for (const p of fixed) add(p, undefined, p === '/' ? 'weekly' : 'monthly', p === '/' ? 1 : p === '/salon' || p === '/rendez-vous' ? 0.9 : 0.7);
  for (const e of entries) {
    const when = e.updatedAt ? new Date(e.updatedAt) : undefined;
    const date = when && !Number.isNaN(when.getTime()) ? when : undefined;
    // « /rendez-vous?service=x » devient la vraie page de la prestation : /soins/x (une adresse = une page pour Google)
    const svc = /^\/rendez-vous\?service=([^&]+)/.exec(e.path);
    if (svc) add(`/soins/${svc[1]}`, date, 'monthly', 0.8);
    else if (!e.path.includes('?')) add(e.path, date, e.path.startsWith('/boutique/') ? 'weekly' : 'monthly', e.path.startsWith('/boutique/') ? 0.8 : 0.6);
  }
  return out;
}
