import type { Prisma, PrismaClient } from '@prisma/client';
import { DEFAULT_EMAIL_TEMPLATES } from '../notifications/default-templates';
import { RESELLER_TERMS_SLUG, RESELLER_TERMS_TITLE, resellerTermsHtml } from '../resellers/reseller-terms';

/**
 * Configuration par défaut d'une nouvelle boutique.
 * Utilisée par le seed ET par l'assistant de création de boutique (console super-admin) :
 * un nouveau client démarre avec un site complet, puis personnalise tout depuis son admin.
 */

type Db = PrismaClient | Prisma.TransactionClient;

export const DEFAULT_THEME = {
  light: {
    background: '#FFFFFF',
    surface: '#FBF5F3',
    softBackground: '#F7EAE6',
    text: '#2B1E1F',
    textSecondary: '#6F5B5C',
    primary: '#905C5D',
    primaryHover: '#7A4A4B',
    onPrimary: '#FFFFFF',
    border: '#EBDCD8',
    success: '#3E7D5A',
    warning: '#B7791F',
    error: '#B3413F',
  },
  dark: {
    background: '#151112',
    surface: '#1F1819',
    softBackground: '#2A2022',
    text: '#F3E9E7',
    textSecondary: '#BFA9AA',
    primary: '#C48F90',
    primaryHover: '#D4A5A6',
    onPrimary: '#151112',
    border: '#3A2D2F',
    success: '#6FB08A',
    warning: '#D9A350',
    error: '#D9706E',
  },
  radius: { card: 20, button: 999, input: 14 },
  fonts: { heading: 'Playfair Display', body: 'Jost' },
  /** Cadres photo disponibles dans le studio */
  frames: ['ARCH', 'ROUNDED', 'CIRCLE', 'OFFSET_BORDER', 'POLAROID', 'BLUSH_LEAVES', 'NONE'],
  /** Thème clair par défaut, sombre uniquement sur action de l'utilisateur */
  defaultMode: 'light',
};

export const DEFAULT_CHECKOUT = {
  guestCheckout: false,
  freeShippingThresholdCents: 7000,
  orderPaymentTimeoutMinutes: 30,
  lowStockDefault: 5,
  minOrderCents: 0,
};

export const DEFAULT_BOOKING = {
  autoConfirm: true,
  minNoticeHours: 24,
  maxHorizonDays: 60,
  slotStepMinutes: 30,
  cancelNoticeHours: 48,
  depositRefundableOnCancel: true,
  holdMinutes: 15,
  reminders: [1440, 120],
  location: { fr: 'Adresse communiquée à la confirmation', en: 'Address shared upon confirmation' },
  requireAccount: true,
  /** Réservation possible sans rien payer en ligne (la cliente peut quand même verser un acompte ou tout payer) */
  payOnSite: true,
  /** Acompte proposé par défaut quand la prestation n'a pas d'acompte propre (% du prix, modifiable par la cliente) */
  defaultDepositPercent: 30,
  /** Acompte minimum accepté en ligne (centimes) — Stripe refuse les paiements sous 0,50 € */
  minDepositCents: 500,
};

export const DEFAULT_TAX = {
  regime: 'FRANCHISE',
  defaultRatePercent: 20,
  franchiseMention: 'TVA non applicable, art. 293 B du CGI',
};

export const DEFAULT_CARRIERS = [
  { code: 'colissimo', name: 'La Poste / Colissimo', trackingUrlTemplate: 'https://www.laposte.fr/outils/suivre-vos-envois?code={number}' },
  { code: 'chronopost', name: 'Chronopost', trackingUrlTemplate: 'https://www.chronopost.fr/tracking-no-cms/suivi-page?listeNumerosLT={number}' },
  { code: 'mondial-relay', name: 'Mondial Relay', trackingUrlTemplate: 'https://www.mondialrelay.fr/suivi-de-colis/?NumeroExpedition={number}' },
  { code: 'dhl', name: 'DHL', trackingUrlTemplate: 'https://www.dhl.com/fr-fr/home/suivi.html?tracking-id={number}' },
  { code: 'ups', name: 'UPS', trackingUrlTemplate: 'https://www.ups.com/track?loc=fr_FR&tracknum={number}' },
  { code: 'other', name: 'Autre', trackingUrlTemplate: null },
];

/**
 * Accueil en 3 parties (court, pour ne pas décourager par un défilement interminable) :
 *  1. bandeau (titre, photo + vidéo, « Découvrir nos produits », « Prendre rendez-vous → ») puis Hydrater / Nourrir / Sublimer
 *  2. notre sélection de soins
 *  3. votre rituel capillaire (texte + vidéo), puis la réassurance
 * Prestations et newsletter restent disponibles mais masquées (réactivables dans Contenu › Pages).
 */
export const DEFAULT_HOME_BLOCKS = [
  {
    id: 'hero',
    type: 'hero',
    visible: true,
    data: {
      title: { fr: 'Les Soins Dasma', en: 'Les Soins Dasma' },
      tagline: { fr: "L'expertise du soin capillaire au service de vos cheveux.", en: 'Hair care expertise, devoted to your hair.' },
      text: {
        fr: 'Des soins naturels et performants pour des cheveux forts, souples et brillants.',
        en: 'Natural, effective care for strong, supple and shiny hair.',
      },
      cta: { label: { fr: 'Découvrir nos produits', en: 'Discover our products' }, href: '/boutique' },
      imageUrl: null,
      videoUrl: null,
      videoFormat: 'vertical',
    },
  },
  {
    id: 'benefits',
    type: 'benefits',
    visible: true,
    data: {
      items: [
        { icon: 'drop', title: { fr: 'Hydrater', en: 'Hydrate' }, text: { fr: 'Préserver la souplesse et le confort du cheveu.', en: 'Keep hair supple and comfortable.' } },
        { icon: 'leaf', title: { fr: 'Nourrir', en: 'Nourish' }, text: { fr: 'Apporter richesse et douceur aux longueurs.', en: 'Bring richness and softness to lengths.' } },
        { icon: 'sparkles', title: { fr: 'Sublimer', en: 'Enhance' }, text: { fr: 'Révéler des cheveux souples, brillants et faciles à coiffer.', en: 'Reveal supple, shiny, easy-to-style hair.' } },
      ],
    },
  },
  {
    id: 'collection',
    type: 'collection',
    visible: true,
    data: { title: { fr: 'Notre sélection de soins', en: 'Our selection of treatments' }, source: 'featured', limit: 6 },
  },
  {
    id: 'ritual',
    type: 'ritual',
    visible: true,
    data: {
      title: { fr: 'Votre rituel capillaire, pensé avec soin.', en: 'Your hair ritual, thoughtfully designed.' },
      text: {
        fr: 'Chez Les Soins Dasma, chaque chevelure mérite une attention particulière.',
        en: 'At Les Soins Dasma, every head of hair deserves special attention.',
      },
      cta: { label: { fr: 'Découvrir notre histoire', en: 'Discover our story' }, href: '/a-propos' },
      highlights: [],
      imageUrl: null,
      videoUrl: null,
      videoFormat: 'horizontal',
    },
  },
  {
    id: 'reassurance',
    type: 'reassurance',
    visible: true,
    data: {
      items: [
        { icon: 'shield', label: { fr: 'Paiement sécurisé', en: 'Secure payment' } },
        { icon: 'truck', label: { fr: 'Livraison rapide', en: 'Fast delivery' } },
        { icon: 'headset', label: { fr: 'Service client réactif', en: 'Responsive support' } },
        { icon: 'heart', label: { fr: 'Satisfaction garantie', en: 'Satisfaction guaranteed' } },
      ],
    },
  },
  {
    id: 'booking',
    type: 'services',
    visible: false,
    data: {
      title: { fr: 'Prendre rendez-vous pour vos tresses', en: 'Book your braids appointment' },
      cta: { label: { fr: 'Réserver', en: 'Book now' }, href: '/rendez-vous' },
    },
  },
  {
    id: 'newsletter',
    type: 'newsletter',
    visible: false,
    data: {
      title: { fr: 'Rejoignez notre communauté', en: 'Join our community' },
      text: { fr: 'Recevez nos conseils beauté et nos offres exclusives.', en: 'Get our beauty tips and exclusive offers.' },
    },
  },
];

const LEGAL_PAGES = [
  { slug: 'mentions-legales', title: { fr: 'Mentions légales', en: 'Legal notice' } },
  { slug: 'cgv', title: { fr: 'Conditions générales de vente', en: 'Terms of sale' } },
  { slug: 'conditions-rendez-vous', title: { fr: 'Conditions de rendez-vous', en: 'Appointment terms' } },
  { slug: 'confidentialite', title: { fr: 'Politique de confidentialité', en: 'Privacy policy' } },
  { slug: 'cookies', title: { fr: 'Politique cookies', en: 'Cookie policy' } },
  { slug: 'livraison-retours', title: { fr: 'Livraisons et retours', en: 'Shipping & returns' } },
  { slug: RESELLER_TERMS_SLUG, title: RESELLER_TERMS_TITLE },
];

export async function bootstrapTenant(
  db: Db,
  tenantId: string,
  opts: { name: string; email?: string } = { name: 'Ma boutique' },
) {
  await db.tenantSettings.upsert({
    where: { tenantId },
    update: {},
    create: {
      tenantId,
      theme: DEFAULT_THEME,
      checkout: DEFAULT_CHECKOUT,
      booking: DEFAULT_BOOKING,
      tax: DEFAULT_TAX,
      branding: { logoUrl: null, logoDarkUrl: null, faviconUrl: null, appIconUrl: null, watermarkUrl: null },
      shop: {
        tradeName: opts.name,
        legalName: opts.name,
        email: opts.email ?? null,
        phone: null,
        address: { line1: '', postalCode: '', city: '', country: 'FR' },
        siret: null,
        vatNumber: null,
        socials: { instagram: null, tiktok: null, facebook: null, linkedin: null, youtube: null, whatsapp: null },
        returnPolicyDays: 14,
      },
      notifications: { adminEmails: opts.email ? [opts.email] : [], senderName: opts.name, replyTo: opts.email ?? null },
      seo: { defaultTitle: { fr: opts.name, en: opts.name }, defaultDescription: { fr: '', en: '' } },
    },
  });

  for (const [i, c] of DEFAULT_CARRIERS.entries()) {
    await db.carrier.upsert({
      where: { tenantId_code: { tenantId, code: c.code } },
      update: {},
      create: { tenantId, ...c, position: i },
    });
  }

  if ((await db.shippingZone.count({ where: { tenantId } })) === 0) {
    await db.shippingZone.create({
      data: {
        tenantId,
        name: { fr: 'France métropolitaine', en: 'Mainland France' },
        countries: ['FR', 'MC'],
        position: 0,
        rates: {
          create: [
            { name: { fr: 'Colissimo domicile', en: 'Colissimo home delivery' }, priceCents: 590, estimate: { fr: '2 à 3 jours ouvrés', en: '2-3 business days' }, position: 0 },
            { name: { fr: 'Point relais', en: 'Pickup point' }, priceCents: 450, estimate: { fr: '3 à 5 jours ouvrés', en: '3-5 business days' }, position: 1 },
            { name: { fr: 'Chronopost express', en: 'Chronopost express' }, priceCents: 1290, freeAboveCents: 15000, estimate: { fr: '24 h', en: '24 h' }, position: 2 },
          ],
        },
      },
    });
    await db.shippingZone.create({
      data: {
        tenantId,
        name: { fr: 'Union européenne', en: 'European Union' },
        countries: ['BE', 'LU', 'DE', 'NL', 'ES', 'IT', 'PT', 'AT', 'IE'],
        position: 1,
        rates: { create: [{ name: { fr: 'Colissimo Europe', en: 'Colissimo Europe' }, priceCents: 1290, freeAboveCents: 12000, estimate: { fr: '4 à 8 jours', en: '4-8 days' } }] },
      },
    });
  }

  await db.page.upsert({
    where: { tenantId_slug: { tenantId, slug: 'accueil' } },
    update: {},
    create: { tenantId, slug: 'accueil', type: 'HOME', title: { fr: 'Accueil', en: 'Home' }, blocks: DEFAULT_HOME_BLOCKS, status: 'PUBLISHED', publishedAt: new Date() },
  });
  await db.page.upsert({
    where: { tenantId_slug: { tenantId, slug: 'a-propos' } },
    update: {},
    create: {
      tenantId,
      slug: 'a-propos',
      type: 'ABOUT',
      title: { fr: 'À propos', en: 'About' },
      status: 'PUBLISHED',
      publishedAt: new Date(),
      blocks: [
        {
          id: 'story',
          type: 'richText',
          visible: true,
          data: {
            title: { fr: 'Notre histoire', en: 'Our story' },
            html: { fr: '<p>Racontez ici l’histoire de la marque et de la fabrication artisanale.</p>', en: '<p>Tell the story of the brand and its handmade production here.</p>' },
          },
        },
      ],
    },
  });
  for (const lp of LEGAL_PAGES) {
    await db.page.upsert({
      where: { tenantId_slug: { tenantId, slug: lp.slug } },
      update: {},
      create: {
        tenantId,
        slug: lp.slug,
        type: 'LEGAL',
        title: lp.title,
        status: 'PUBLISHED',
        publishedAt: new Date(),
        blocks: [
          {
            id: 'content',
            type: 'richText',
            visible: true,
            data: lp.slug === RESELLER_TERMS_SLUG ? { generated: true, html: resellerTermsHtml(opts.name) } : { html: { fr: '<p>À compléter.</p>', en: '<p>To be completed.</p>' } },
          },
        ],
      },
    });
  }

  await db.menu.upsert({
    where: { tenantId_key: { tenantId, key: 'header' } },
    update: {},
    create: {
      tenantId,
      key: 'header',
      items: [
        { label: { fr: 'Accueil', en: 'Home' }, href: '/' },
        { label: { fr: 'Boutique', en: 'Shop' }, href: '/boutique' },
        { label: { fr: 'Nos soins', en: 'Our care' }, href: '/nos-soins' },
        { label: { fr: 'Rendez-vous', en: 'Appointments' }, href: '/rendez-vous' },
        { label: { fr: 'À propos', en: 'About' }, href: '/a-propos' },
        { label: { fr: 'Contact', en: 'Contact' }, href: '/contact' },
      ],
    },
  });
  await db.menu.upsert({
    where: { tenantId_key: { tenantId, key: 'footer-legal' } },
    update: {},
    create: { tenantId, key: 'footer-legal', items: LEGAL_PAGES.map((p) => ({ label: p.title, href: `/${p.slug}` })) },
  });

  if ((await db.banner.count({ where: { tenantId } })) === 0) {
    await db.banner.createMany({
      data: [
        { tenantId, text: { fr: 'Livraison offerte dès 70 € d’achat', en: 'Free shipping from €70' }, position: 0 },
        { tenantId, text: { fr: 'Des soins naturels et efficaces', en: 'Natural, effective care' }, position: 1 },
      ],
    });
  }

  if ((await db.faq.count({ where: { tenantId } })) === 0) {
    await db.faq.createMany({
      data: [
        { tenantId, category: 'livraison', position: 0, question: { fr: 'Quels sont les délais de livraison ?', en: 'How long does delivery take?' }, answer: { fr: 'Les commandes sont préparées sous 48 h ouvrées puis confiées au transporteur choisi.', en: 'Orders are prepared within 2 business days, then handed to the chosen carrier.' } },
        { tenantId, category: 'rendez-vous', position: 1, question: { fr: 'Comment préparer mes cheveux avant les tresses ?', en: 'How should I prepare my hair before braiding?' }, answer: { fr: 'Venez avec les cheveux lavés et démêlés, sauf si la prestation inclut le lavage.', en: 'Come with washed and detangled hair, unless washing is included.' } },
      ],
    });
  }

  // Une seule requête (au lieu d'un upsert par modèle) : rapide même sur une base lente
  await db.emailTemplate.createMany({
    data: DEFAULT_EMAIL_TEMPLATES.map((tpl) => ({ tenantId, key: tpl.key, subject: tpl.subject, html: tpl.html, push: tpl.push ?? {} })),
    skipDuplicates: true,
  });

  if ((await db.availabilityRule.count({ where: { tenantId } })) === 0) {
    // Du mardi au samedi, 9 h – 18 h (modifiable dans l'admin)
    await db.availabilityRule.createMany({
      data: [2, 3, 4, 5, 6].map((weekday) => ({ tenantId, weekday, startTime: '09:00', endTime: '18:00', capacity: 1 })),
    });
  }
}
