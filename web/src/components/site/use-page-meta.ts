'use client';

import { useEffect } from 'react';
import { useSite } from '@/lib/theme';

/** Texte affichable uniquement (un champ multilingue vide `{}` ou une valeur inattendue ne doit jamais faire planter la page) */
const asText = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

/** Titre et description de l'onglet (pages rendues côté navigateur) */
export function usePageMeta(rawTitle?: unknown, rawDescription?: unknown, rawImage?: unknown) {
  const site = useSite();
  const title = asText(rawTitle);
  const description = asText(rawDescription);
  const image = asText(rawImage);
  const shop = asText(site?.shop?.name);
  useEffect(() => {
    if (title) document.title = shop && !title.includes(shop) ? `${title} — ${shop}` : title;
    else if (shop) document.title = shop;
    const set = (selector: string, attr: string, key: string, value: string | undefined | null) => {
      if (!value) return;
      let el = document.head.querySelector<HTMLMetaElement>(selector);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.content = value;
    };
    set('meta[name="description"]', 'name', 'description', description ?? asText(site?.seo?.defaultDescription));
    set('meta[property="og:title"]', 'property', 'og:title', title ?? shop);
    set('meta[property="og:description"]', 'property', 'og:description', description);
    set('meta[property="og:image"]', 'property', 'og:image', image);
  }, [title, description, image, shop, site?.seo?.defaultDescription]);
}

/** Données structurées JSON-LD (produit, organisation…) */
export function useJsonLd(data: Record<string, unknown> | null) {
  useEffect(() => {
    if (!data) return;
    const el = document.createElement('script');
    el.type = 'application/ld+json';
    el.text = JSON.stringify(data);
    document.head.appendChild(el);
    return () => {
      el.remove();
    };
  }, [data]);
}
