/** Types de la vitrine publique (boutique, panier, commande, rendez-vous, contenu). */
import type { CartResellerInfo } from './reseller';
import type { Address, Appointment, Localized, MediaImage, PaymentMode, ProductCard } from './types';

export interface CartLine {
  variantId: string;
  productId: string;
  slug: string;
  name: Localized;
  variantName: Localized | null;
  volume: string | null;
  sku: string | null;
  image: MediaImage | null;
  unitPriceCents: number;
  /** Prix vendeur unitaire appliqué (revendeur ayant atteint le minimum de commande) */
  resellerUnitCents?: number | null;
  compareAtCents: number | null;
  quantity: number;
  totalCents: number;
  weightGrams: number;
  available: number;
  issue: 'UNAVAILABLE' | 'OUT_OF_STOCK' | 'REDUCED' | null;
}

export interface CartView {
  token: string;
  lines: CartLine[];
  itemCount: number;
  subtotalCents: number;
  discountCents: number;
  subtotalAfterDiscountCents: number;
  weightGrams: number;
  promo: { code: string; type: string; value: number } | null;
  promoError: string | null;
  freeShipping: boolean;
  hasIssues: boolean;
  freeShippingProgress: { reached: boolean; remainingCents: number; thresholdCents: number } | null;
  /** Renseigné uniquement pour un revendeur validé */
  reseller: CartResellerInfo | null;
  /** Quantité maximale d'un même article (plus élevée pour un revendeur) */
  maxPerLine: number;
}

export interface Variant {
  id: string;
  sku: string | null;
  name: Localized | null;
  volume: string | null;
  priceCents: number;
  compareAtCents: number | null;
  inStock: boolean;
  lowStock: boolean;
  stockLeft: number | null;
  isDefault: boolean;
  weightGrams: number;
}

export interface CategoryNode {
  id: string;
  slug: string;
  name: Localized;
  description?: Localized | null;
  productCount: number;
  children: CategoryNode[];
}

export interface ProductDetail {
  id: string;
  slug: string;
  type: string;
  name: Localized;
  subtitle: Localized | null;
  shortDescription: Localized | null;
  description: Localized | null;
  benefits: Localized | null;
  usage: Localized | null;
  precautions: Localized | null;
  inci: string | null;
  hairTypes: string[];
  benefitTags: string[];
  labels: string[];
  badges: string[];
  isNew: boolean;
  seo: { title?: Localized; description?: Localized } | null;
  cosmetic: { paoMonths: number | null };
  averageRating: number;
  reviewCount: number;
  variants: Variant[];
  images: MediaImage[];
  categories: { id: string; slug: string; name: Localized }[];
  kitItems: { quantity: number; variantId: string; variantName: Localized | null; product: { id: string; slug: string; name: Localized } }[];
  complementary: ProductCard[];
  ratingBreakdown: Record<string, number>;
}

export interface Review {
  id: string;
  rating: number;
  title: string | null;
  body: string;
  mediaUrls: string[];
  verifiedPurchase: boolean;
  reply: string | null;
  createdAt: string;
  author: string;
}

export interface MyReview {
  eligible: boolean;
  review: (Review & { status: 'PENDING' | 'APPROVED' | 'REJECTED' }) | null;
}

export interface Facets {
  hairTypes: string[];
  benefits: string[];
  labels: string[];
  price: { min: number; max: number };
}

export interface ShippingOption {
  id: string;
  zoneId: string;
  name: Localized | string;
  estimate: Localized | string | null;
  priceCents: number;
  originalPriceCents: number;
  free: boolean;
}

export interface CheckoutResult {
  order: { id: string; number: string; totalCents: number };
  payment: { required: boolean; simulated?: boolean; clientSecret?: string; publishableKey?: string; stripeAccount?: string | null; expiresAt?: string | null };
}

export interface PageBlock {
  id: string;
  type: string;
  visible: boolean;
  data: Record<string, any>;
}

export interface SitePage {
  id: string;
  slug: string;
  type: string;
  title: string;
  seo: { title?: string; description?: string } | null;
  blocks: PageBlock[];
  updatedAt: string;
}

export interface FaqItem {
  id: string;
  category: string | null;
  question: string;
  answer: string;
}

export interface GalleryEntry {
  id: string;
  caption: string | null;
  frame: string;
  service: { id: string; slug: string; name: string } | null;
  media: MediaImage;
}

export interface ServiceOption {
  id: string;
  group: string | null;
  name: Localized;
  priceCents: number;
  extraMinutes: number;
}

export interface PublicService {
  id: string;
  slug: string;
  name: Localized;
  description: Localized | null;
  instructions: Localized | null;
  durationMinutes: number;
  priceCents: number;
  priceFrom: boolean;
  depositType: string;
  depositValue: number;
  /** Acompte proposé (modifiable par la cliente) */
  depositCents: number;
  /** Ce qui est exigé au minimum : FREE quand on peut réserver sans payer */
  paymentMode: PaymentMode;
  /** Réservation possible sans rien payer en ligne */
  payOnSite?: boolean;
  options: ServiceOption[];
  images: MediaImage[];
}

export interface BookingQuote {
  durationMinutes: number;
  priceCents: number;
  paymentMode: PaymentMode;
  /** Acompte proposé (pré-rempli, modifiable par la cliente) */
  depositCents: number;
  /** Acompte minimum accepté en ligne */
  minDepositCents?: number;
  /** Réservation possible sans rien payer en ligne */
  payOnSite?: boolean;
  balanceCents: number;
  options: { id: string; name: Localized; priceCents: number; extraMinutes: number }[];
}

export interface BookingResult {
  appointment: Appointment;
  payment: { required: boolean; simulated?: boolean; clientSecret?: string; publishableKey?: string; stripeAccount?: string | null; expiresAt?: string | null };
}

export type { Address };
