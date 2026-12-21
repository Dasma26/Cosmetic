/**
 * Générateurs de métadonnées et de données structurées (schema.org) pour Google.
 * Tout vient des Réglages de l'administration : rien n'est écrit en dur (adresse, horaires, prix…).
 */
import type { Metadata } from 'next';
import type { SiteConfig } from './types';
import type { ProductDetail, PublicService } from './shop-types';
import {
  DAYS_SCHEMA,
  L,
  SITE_URL,
  absUrl,
  clip,
  eur,
  getConfig,
  getServices,
  groupHours,
  inCity,
  intlPhone,
  salonInfo,
  stripHtml,
  topServiceNames,
  type FaqItem,
  type SalonInfo,
} from './seo-data';

export const salonId = `${SITE_URL}/#salon`;
export const websiteId = `${SITE_URL}/#website`;

// ─── Données structurées ───────────────────────────────────────────────────

export function salonJsonLd(config: SiteConfig | null, services: PublicService[], photos: string[] = []) {
  const s = salonInfo(config);
  const seo = config?.seo ?? {};
  const logo = absUrl(config?.branding?.logoUrl) ?? absUrl('/brand/logo.png');
  const share = absUrl(typeof seo.shareImageUrl === 'string' ? seo.shareImageUrl : undefined);
  const prices = services.map((x) => x.priceCents).filter((p) => p > 0);
  const priceRange = prices.length ? (Math.min(...prices) === Math.max(...prices) ? eur(prices[0]) : `${eur(Math.min(...prices))} - ${eur(Math.max(...prices))}`) : undefined;
  const phone = intlPhone(s.phone);
  const description = clip(stripHtml(typeof seo.defaultDescription === 'string' ? seo.defaultDescription : '') || defaultDescription(s, services), 300);
  const spec = groupHours(s.hours).map((g) => ({
    '@type': 'OpeningHoursSpecification',
    dayOfWeek: g.days.sort().map((d) => DAYS_SCHEMA[d - 1]).filter(Boolean),
    opens: g.opens,
    closes: g.closes,
  }));
  return {
    '@context': 'https://schema.org',
    '@type': 'HairSalon',
    '@id': salonId,
    name: s.name,
    url: SITE_URL,
    description,
    ...(share || logo || photos.length ? { image: [share, ...photos, logo].filter((x, i, a): x is string => !!x && a.indexOf(x) === i) } : {}),
    ...(logo ? { logo } : {}),
    ...(phone ? { telephone: phone } : {}),
    ...(s.email ? { email: s.email } : {}),
    ...(s.street && s.city
      ? { address: { '@type': 'PostalAddress', streetAddress: s.street, ...(s.postalCode ? { postalCode: s.postalCode } : {}), addressLocality: s.city, addressCountry: s.country } }
      : {}),
    ...(s.latitude !== null && s.longitude !== null ? { geo: { '@type': 'GeoCoordinates', latitude: s.latitude, longitude: s.longitude } } : {}),
    ...(spec.length ? { openingHoursSpecification: spec } : {}),
    ...(priceRange ? { priceRange } : {}),
    currenciesAccepted: 'EUR',
    ...(s.city ? { areaServed: { '@type': 'City', name: s.city } } : {}),
    ...(s.sameAs.length ? { sameAs: s.sameAs } : {}),
    ...(services.length
      ? {
          hasOfferCatalog: {
            '@type': 'OfferCatalog',
            name: 'Prestations',
            itemListElement: services.map((v) => ({
              '@type': 'Offer',
              ...(v.priceCents > 0 ? { price: (v.priceCents / 100).toFixed(2), priceCurrency: 'EUR' } : {}),
              url: `${SITE_URL}/soins/${v.slug}`,
              itemOffered: { '@type': 'Service', name: L(v.name), url: `${SITE_URL}/soins/${v.slug}` },
            })),
          },
        }
      : {}),
    potentialAction: {
      '@type': 'ReserveAction',
      target: { '@type': 'EntryPoint', urlTemplate: `${SITE_URL}/rendez-vous`, inLanguage: 'fr', actionPlatform: ['http://schema.org/DesktopWebPlatform', 'http://schema.org/MobileWebPlatform'] },
      result: { '@type': 'Reservation', name: 'Prendre rendez-vous' },
    },
  };
}

export function websiteJsonLd(name: string) {
  return { '@context': 'https://schema.org', '@type': 'WebSite', '@id': websiteId, url: SITE_URL, name, inLanguage: 'fr-FR', publisher: { '@id': salonId } };
}

export function serviceJsonLd(service: PublicService, salon: SalonInfo) {
  const name = L(service.name);
  const description = stripHtml(L(service.description));
  const image = service.images.map((i) => absUrl(i.jpegUrl ?? i.url)).filter(Boolean);
  const url = `${SITE_URL}/soins/${service.slug}`;
  return {
    '@context': 'https://schema.org',
    '@type': 'Service',
    '@id': `${url}#service`,
    name,
    url,
    ...(description ? { description } : {}),
    ...(image.length ? { image } : {}),
    serviceType: name,
    provider: { '@id': salonId },
    ...(salon.city ? { areaServed: { '@type': 'City', name: salon.city } } : {}),
    ...(service.priceCents > 0
      ? { offers: { '@type': 'Offer', price: (service.priceCents / 100).toFixed(2), priceCurrency: 'EUR', url: `${SITE_URL}/rendez-vous?service=${service.slug}`, availability: 'https://schema.org/InStock' } }
      : {}),
  };
}

/** Fiche produit lisible par Google (prix, disponibilité, avis) : éligible aux résultats « marchands » gratuits */
export function productJsonLd(p: ProductDetail) {
  const url = `${SITE_URL}/boutique/${p.slug}`;
  const image = p.images.map((i) => absUrl(i.jpegUrl ?? i.url)).filter(Boolean);
  const description = stripHtml(L(p.shortDescription) || L(p.description));
  const variants = p.variants ?? [];
  const def = variants.find((v) => v.isDefault) ?? variants[0];
  const pool = variants.some((v) => v.inStock) ? variants.filter((v) => v.inStock) : variants;
  const prices = pool.map((v) => v.priceCents);
  const availability = variants.some((v) => v.inStock) ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock';
  const offers = !variants.length
    ? undefined
    : variants.length === 1
      ? { '@type': 'Offer', url, price: (variants[0].priceCents / 100).toFixed(2), priceCurrency: 'EUR', availability }
      : { '@type': 'AggregateOffer', url, lowPrice: (Math.min(...prices) / 100).toFixed(2), highPrice: (Math.max(...prices) / 100).toFixed(2), offerCount: variants.length, priceCurrency: 'EUR', availability };
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    '@id': `${url}#product`,
    name: L(p.name),
    url,
    ...(description ? { description } : {}),
    ...(image.length ? { image } : {}),
    ...(def?.sku ? { sku: def.sku } : {}),
    ...(p.reviewCount > 0 ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: p.averageRating, reviewCount: p.reviewCount } } : {}),
    ...(offers ? { offers } : {}),
  };
}

export function faqJsonLd(items: FaqItem[]) {
  if (!items.length) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((q) => ({ '@type': 'Question', name: stripHtml(q.question), acceptedAnswer: { '@type': 'Answer', text: stripHtml(q.answer) } })),
  };
}

export function breadcrumbJsonLd(trail: { name: string; path: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((t, i) => ({ '@type': 'ListItem', position: i + 1, name: t.name, item: `${SITE_URL}${t.path}` })),
  };
}

// ─── Textes par défaut (construits à partir des vraies prestations) ────────

export function defaultTitle(s: SalonInfo, _services: PublicService[]): string {
  return `${s.name} — Salon de coiffure et soins capillaires${inCity(s)}`;
}

export function defaultDescription(s: SalonInfo, services: PublicService[]): string {
  const names = topServiceNames(services, 3);
  return clip(`${s.name}${inCity(s)}${names.length ? ` : ${names.join(', ')}` : ''}. Réservation en ligne.`);
}

/**
 * Titre et description de l'accueil. Si l'administration n'a rien personnalisé (ou a laissé le simple nom de la
 * boutique, valeur d'origine), on génère un texte utile à Google à partir de l'adresse et des prestations.
 */
export function resolvedDefaults(config: SiteConfig | null, services: PublicService[]) {
  const s = salonInfo(config);
  const seo = config?.seo ?? {};
  const custom = (v: unknown) => (typeof v === 'string' && v.trim() && v.trim().toLowerCase() !== s.name.toLowerCase() ? v.trim() : '');
  return {
    title: custom(seo.defaultTitle) || defaultTitle(s, services),
    description: custom(seo.defaultDescription) || defaultDescription(s, services),
  };
}

// ─── Métadonnées Next.js ───────────────────────────────────────────────────

/**
 * Métadonnées complètes d'une page : titre, description, lien canonique, aperçu de partage.
 * (Next.js ne fusionne pas `openGraph` entre une page et la mise en page : on le redonne en entier.)
 */
export async function pageMetadata(opts: { title?: string; description?: string; path: string; image?: string | null; noindex?: boolean; absoluteTitle?: boolean }): Promise<Metadata> {
  const config = await getConfig();
  const s = salonInfo(config);
  const seo = config?.seo ?? {};
  const share = absUrl(opts.image ?? undefined) ?? absUrl(typeof seo.shareImageUrl === 'string' ? seo.shareImageUrl : undefined) ?? `${SITE_URL}/og`;
  const title = opts.title ? (opts.absoluteTitle ? opts.title : `${opts.title} — ${s.name}`) : undefined;
  const description = opts.description ? clip(stripHtml(opts.description)) : undefined;
  const url = `${SITE_URL}${opts.path === '/' ? '' : opts.path}`;
  return {
    ...(opts.title ? { title: opts.absoluteTitle ? { absolute: opts.title } : opts.title } : {}),
    ...(description ? { description } : {}),
    alternates: { canonical: url },
    ...(opts.noindex ? { robots: { index: false, follow: true } } : {}),
    openGraph: {
      type: 'website',
      locale: 'fr_FR',
      siteName: s.name,
      url,
      ...(title ? { title } : {}),
      ...(description ? { description } : {}),
      images: [{ url: share, width: 1200, height: 630, alt: s.name }],
    },
    twitter: { card: 'summary_large_image', ...(title ? { title } : {}), ...(description ? { description } : {}), images: [share] },
  };
}

/** Descriptions des pages principales, bâties sur les réglages du salon */
export async function describe(kind: 'booking' | 'gallery' | 'contact' | 'faq' | 'shop' | 'locator' | 'salon') {
  const [config, services] = await Promise.all([getConfig(), getServices()]);
  const s = salonInfo(config);
  const names = topServiceNames(services, 4).join(', ');
  const city = inCity(s);
  switch (kind) {
    case 'booking':
      return { title: `Prendre rendez-vous${city}`, description: `Réservez en ligne votre prestation chez ${s.name}${city}${names ? ` : ${names}` : ''}. Choisissez un créneau libre en quelques clics.` };
    case 'gallery':
      return { title: `Galerie photos${city}`, description: `Découvrez l'ambiance et les réalisations du salon ${s.name}${city} : coiffures, soins et moments de détente.` };
    case 'contact':
      return { title: 'Contact et accès', description: `Adresse, téléphone, horaires et formulaire de contact de ${s.name}${city}. Une question ? Nous répondons rapidement.` };
    case 'faq':
      return { title: 'Questions fréquentes', description: `Réponses aux questions les plus posées sur nos prestations, rendez-vous, paiements et livraisons chez ${s.name}.` };
    case 'shop':
      return { title: 'Boutique de soins capillaires', description: `Shampooings, masques, huiles et soins pour cheveux texturés : la boutique en ligne ${s.name}, livraison rapide.` };
    case 'locator':
      return { title: 'Où nous trouver', description: `Retrouvez les produits ${s.name} chez nos revendeurs partenaires et au salon${city}.` };
    case 'salon':
      return {
        title: `Le salon${city}`,
        description: `${s.name}${city} : ${names || 'soins capillaires et coiffure afro'}. Adresse, horaires, tarifs et réservation en ligne.`,
      };
  }
}
