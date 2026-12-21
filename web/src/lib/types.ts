/** Types partagés avec l'API (forme des réponses JSON). */

export type Localized = Record<string, string>;

export type Role = 'SUPER_ADMIN' | 'ADMIN' | 'STAFF' | 'CUSTOMER';

export type Permission = 'catalog' | 'orders' | 'shipping' | 'agenda' | 'customers' | 'content' | 'marketing' | 'settings' | 'reports';

export interface PublicUser {
  id: string;
  tenantId: string | null;
  email: string;
  emailVerifiedAt: string | null;
  role: Role;
  permissions: string[];
  civility: string | null;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  locale: string;
  theme: 'light' | 'dark' | 'system';
  marketingConsent: boolean;
  twoFactorEnabled: boolean;
  loyaltyPoints: number;
  hasPassword: boolean;
  /** Compte relié à Google / Apple */
  hasGoogle?: boolean;
  hasApple?: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface AuthPayload {
  user: PublicUser;
  accessToken: string;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

export interface MediaImage {
  id: string;
  status?: string;
  url: string | null;
  thumbUrl: string | null;
  jpegUrl: string | null;
  srcset?: { avif: string; webp: string };
  width: number | null;
  height: number | null;
  alt: Localized | null;
  frame: string;
  focal: { x: number; y: number };
  missingAlt?: string[];
}

export interface Address {
  id: string;
  label?: string | null;
  civility: string | null;
  firstName: string;
  lastName: string;
  company: string | null;
  line1: string;
  line2: string | null;
  postalCode: string;
  city: string;
  region: string | null;
  country: string;
  phone: string;
  instructions: string | null;
  isDefaultShipping: boolean;
  isDefaultBilling: boolean;
}

export type OrderStatus = 'PENDING_PAYMENT' | 'PAID' | 'PREPARING' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED' | 'REFUNDED' | 'RETURNED';

export interface OrderListItem {
  id: string;
  number: string;
  status: OrderStatus;
  paymentStatus: string;
  totalCents: number;
  currency: string;
  createdAt: string;
  itemCount: number;
  thumbs: { name: Localized; imageUrl: string | null }[];
  customerName: string;
  email: string;
  city?: string;
  shippingMethodName: Localized | string | null;
  hasTracking: boolean;
  tracking: { carrierName: string; trackingNumber: string; trackingUrl: string | null } | null;
}

export interface OrderItem {
  id: string;
  productId: string | null;
  variantId: string | null;
  name: Localized;
  variantName: Localized | null;
  sku: string | null;
  imageUrl: string | null;
  unitPriceCents: number;
  quantity: number;
  totalCents: number;
}

export interface Shipment {
  id: string;
  carrierName: string;
  trackingNumber: string;
  trackingUrl: string | null;
  status: string;
  items?: unknown;
  shippedAt: string | null;
  deliveredAt: string | null;
  note?: string | null;
  carrierId?: string | null;
}

export interface OrderDetail {
  id: string;
  number: string;
  status: OrderStatus;
  paymentStatus: string;
  currency: string;
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
  refundedCents: number;
  promoCode: string | null;
  reseller?: { companyName: string; siret: string | null; percent: number; tierName?: Localized | null; tierPercent?: number; tierDiscountCents?: number } | null;
  shippingMethodName: Localized | string | null;
  shippingAddress: Record<string, string>;
  billingAddress: Record<string, string>;
  customerNote: string | null;
  email: string;
  locale: string;
  expiresAt: string | null;
  paidAt: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  items: OrderItem[];
  shipments: Shipment[];
  invoices: { id: string; type: string; number: string; totalCents: number; issuedAt: string }[];
  timeline: {
    steps: { step: string; at: string | null; done: boolean; current: boolean }[];
    terminal: { status: string; at: string | null } | null;
  };
  // Admin uniquement
  userId?: string | null;
  internalNote?: string | null;
  totalWeightGrams?: number;
  refunds?: { id: string; amountCents: number; reason?: string | null; createdAt: string }[];
  events?: { id: string; type: string; data: Record<string, unknown> | null; createdAt: string }[];
}

export type AppointmentStatus = 'PENDING_PAYMENT' | 'PENDING' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW';

/** Réservation gratuite, acompte, ou paiement intégral */
export type PaymentMode = 'FREE' | 'DEPOSIT' | 'FULL';

export interface Appointment {
  id: string;
  number: string;
  status: AppointmentStatus;
  source: string;
  service: { id: string; slug: string; name: Localized; instructions: Localized | null };
  startAt: string;
  endAt: string;
  durationMinutes: number;
  options: { id: string; name: Localized; priceCents: number; extraMinutes: number }[];
  priceCents: number;
  depositCents: number;
  depositPaidCents: number;
  depositRefundedCents: number;
  balanceCents: number;
  paymentMode: PaymentMode;
  customerName: string;
  customerEmail: string;
  customerPhone: string | null;
  customerNotes: string | null;
  inspirationUrls: string[];
  holdExpiresAt: string | null;
  cancelReason: string | null;
  cancelledAt: string | null;
  createdAt: string;
  userId: string | null;
  policy: { cancelNoticeHours: number; cancelDeadline: string; depositRefundableOnCancel: boolean };
  canCancel: boolean;
  canCancelFree: boolean;
  canReschedule: boolean;
  googleCalendarUrl: string | null;
  icsUrl: string | null;
  adminNotes?: string | null;
  locale?: string;
  /** Admin : encaissements */
  depositPaidAt?: string | null;
  onSitePaidCents?: number;
  onSiteMethod?: OnSiteMethod | null;
  completedAt?: string | null;
  collectedCents?: number;
}

export type OnSiteMethod = 'CASH' | 'CARD' | 'TRANSFER' | 'OTHER';

export interface ProductCard {
  id: string;
  slug: string;
  status: string;
  type: string;
  name: Localized;
  subtitle: Localized | null;
  badges: string[];
  labels: string[];
  benefitTags: string[];
  hairTypes: string[];
  isNew: boolean;
  isFeatured: boolean;
  image: MediaImage | null;
  hoverImage: MediaImage | null;
  priceCents: number;
  compareAtCents: number | null;
  priceFrom: boolean;
  defaultVariantId: string | null;
  variantsCount: number;
  inStock: boolean;
  lowStock: boolean;
  stock: number;
  averageRating: number;
  reviewCount: number;
  soldCount: number;
  createdAt: string;
  missingTranslations?: string[];
}

export interface Notification {
  id: string;
  category: string;
  title: string;
  body: string;
  url: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface SiteConfig {
  tenant: { slug: string; name: string; currency: string; timezone: string; defaultLocale: string; locales: string[]; modules: Record<string, boolean> };
  locale: string;
  branding: { logoUrl?: string; logoDarkUrl?: string; faviconUrl?: string; [k: string]: unknown };
  theme: {
    light: Record<string, string>;
    dark: Record<string, string>;
    radius?: { card?: number; button?: number; input?: number };
    fonts?: { heading?: string; body?: string };
    frames?: string[];
    defaultMode?: 'light' | 'dark' | 'system';
  };
  shop: { name: string; email: string | null; phone: string | null; address: Record<string, string> | null; socials: Record<string, string>; returnPolicyDays: number };
  checkout: { freeShippingThresholdCents: number; guestCheckout: boolean; minOrderCents: number; abandonedCartEnabled?: boolean; abandonedCartHours?: number; abandonedCartPromoCode?: string | null };
  booking: { location: string; cancelNoticeHours: number; minNoticeHours: number; maxHorizonDays: number; requireAccount: boolean; /** Horaires d'ouverture (1 = lundi … 7 = dimanche) */ hours?: { weekday: number; startTime: string; endTime: string }[] };
  vacation: { enabled: boolean; message?: string | null; until?: string | null };
  reseller?: { enabled: boolean; locator: boolean };
  pushPublicKey: string | null;
  banner?: { id: string; text: string; link: string | null } | null;
  menus?: Record<string, MenuItem[]>;
  seo?: {
    defaultTitle?: string;
    defaultDescription?: string;
    shareImageUrl?: string;
    /** Lien de la fiche Google (Google Business Profile) */
    googleProfileUrl?: string;
    /** Lien direct « Laisser un avis » de la fiche Google */
    googleReviewUrl?: string;
    /** Code de validation Google Search Console (balise HTML) */
    googleSiteVerification?: string;
    /** Autres fiches officielles (Reservio, PagesJaunes, HeadSpaMap…) : une adresse par ligne */
    sameAs?: string[] | string;
    latitude?: number | string;
    longitude?: number | string;
    /** Demande d'avis Google par e-mail après chaque rendez-vous (active par défaut si le lien d'avis est renseigné) */
    reviewRequestEnabled?: boolean;
    reviewRequestDelayHours?: number;
    [k: string]: unknown;
  };
  googleClientId?: string | null;
  /** Services ID « Se connecter avec Apple » (vide : bouton masqué) */
  appleClientId?: string | null;
  stripePublishableKey?: string | null;
}

export interface MenuItem {
  label: string;
  href: string;
  children?: MenuItem[];
  external?: boolean;
}

export const ADMIN_ROLES: Role[] = ['SUPER_ADMIN', 'ADMIN', 'STAFF'];
