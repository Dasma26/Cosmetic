import type { Prisma } from '@prisma/client';

export const VARIANT_WITH_PRODUCT = {
  product: {
    include: {
      kitItems: { include: { variant: true } },
      images: { orderBy: { position: 'asc' }, take: 1, include: { media: true } },
    },
  },
} satisfies Prisma.ProductVariantInclude;

export type VariantWithProduct = Prisma.ProductVariantGetPayload<{ include: typeof VARIANT_WITH_PRODUCT }>;

/** Un produit est vendable s'il est publié (ou programmé et déjà échu) */
export function isSellable(p: { status: string; publishAt: Date | null }): boolean {
  return p.status === 'PUBLISHED' || (p.status === 'SCHEDULED' && !!p.publishAt && p.publishAt <= new Date());
}

/** Stock disponible d'une variante. Pour un coffret : limité par le composant le plus rare. */
export function availableStock(v: VariantWithProduct): number {
  const kit = v.product.type === 'KIT' ? v.product.kitItems : [];
  if (kit.length) return Math.max(0, Math.min(...kit.map((k) => Math.floor(k.variant.stock / k.quantity))));
  return Math.max(0, v.stock);
}

/** Variantes réellement décrémentées lors d'une commande (composants d'un coffret, sinon la variante elle-même) */
export function stockConsumption(v: VariantWithProduct, quantity: number): { variantId: string; quantity: number }[] {
  const kit = v.product.type === 'KIT' ? v.product.kitItems : [];
  if (kit.length) return kit.map((k) => ({ variantId: k.variantId, quantity: k.quantity * quantity }));
  return [{ variantId: v.id, quantity }];
}
