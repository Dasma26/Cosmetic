import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/seo-data';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        // Espaces privés et pages sans intérêt pour Google (panier, suivi, connexion, outils techniques)
        disallow: ['/admin', '/compte', '/commande', '/panier', '/suivi', '/connexion', '/inscription', '/mot-de-passe-oublie', '/hors-ligne', '/newsletter', '/installer', '/version', '/pwa/', '/api/'],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
