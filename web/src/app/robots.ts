import type { MetadataRoute } from 'next';

const SITE = (process.env.NEXT_PUBLIC_SITE_URL ?? '').replace(/\/$/, '');

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/admin', '/compte', '/commande', '/panier', '/suivi', '/connexion', '/inscription', '/api/'] }],
    ...(SITE ? { sitemap: `${SITE}/sitemap.xml` } : {}),
  };
}
