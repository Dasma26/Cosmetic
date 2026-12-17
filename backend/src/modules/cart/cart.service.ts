import { BadRequestException, Injectable } from '@nestjs/common';
import type { Cart } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { presentMedia } from '../media/media.presenter';
import { PromotionsService } from '../promotions/promotions';
import { ResellerPricingService } from '../resellers/reseller-pricing';
import { ShippingService } from '../shipping/shipping.service';
import { availableStock, isSellable, VARIANT_WITH_PRODUCT, VariantWithProduct } from './stock.util';

export interface CartLine {
  variantId: string;
  productId: string;
  slug: string;
  name: unknown;
  variantName: unknown;
  volume: string | null;
  sku: string;
  image: ReturnType<typeof presentMedia>;
  unitPriceCents: number;
  compareAtCents: number | null;
  quantity: number;
  totalCents: number;
  /** Prix vendeur unitaire appliqué (revendeur dont le minimum de commande est atteint), sinon null */
  resellerUnitCents: number | null;
  weightGrams: number;
  available: number;
  /** OUT_OF_STOCK | REDUCED | UNAVAILABLE : à signaler à la cliente avant le paiement */
  issue: 'OUT_OF_STOCK' | 'REDUCED' | 'UNAVAILABLE' | null;
}

@Injectable()
export class CartService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly promotions: PromotionsService,
    private readonly shipping: ShippingService,
    private readonly resellers: ResellerPricingService,
  ) {}

  /** Panier de la cliente connectée, ou panier invité identifié par son jeton. Créé si besoin. */
  async resolve(tenantId: string, opts: { userId?: string; token?: string }): Promise<Cart> {
    if (opts.userId) {
      const existing = await this.prisma.cart.findFirst({ where: { tenantId, userId: opts.userId }, orderBy: { updatedAt: 'desc' } });
      if (existing) return existing;
      // Un jeton invité fourni à la première requête connectée est fusionné
      if (opts.token) await this.attachGuestCart(tenantId, opts.userId, opts.token);
      const attached = await this.prisma.cart.findFirst({ where: { tenantId, userId: opts.userId } });
      return attached ?? this.prisma.cart.create({ data: { tenantId, userId: opts.userId } });
    }
    if (opts.token) {
      const guest = await this.prisma.cart.findFirst({ where: { tenantId, token: opts.token, userId: null } });
      if (guest) return guest;
    }
    return this.prisma.cart.create({ data: { tenantId } });
  }

  /** Rattache (ou fusionne) le panier invité au compte lors de la connexion / inscription */
  async attachGuestCart(tenantId: string, userId: string, token: string) {
    const guest = await this.prisma.cart.findFirst({ where: { tenantId, token, userId: null }, include: { items: true } });
    if (!guest) return;
    const mine = await this.prisma.cart.findFirst({ where: { tenantId, userId }, include: { items: true } });
    if (!mine) {
      await this.prisma.cart.update({ where: { id: guest.id }, data: { userId } });
      return;
    }
    const max = await this.resellers.maxPerLine(tenantId, userId);
    await this.prisma.$transaction(async (tx) => {
      for (const item of guest.items) {
        const clash = mine.items.find((i) => i.variantId === item.variantId);
        if (clash) {
          await tx.cartItem.update({ where: { id: clash.id }, data: { quantity: Math.min(max, clash.quantity + item.quantity) } });
        } else {
          await tx.cartItem.create({ data: { cartId: mine.id, variantId: item.variantId, quantity: item.quantity } });
        }
      }
      if (!mine.promoCode && guest.promoCode) await tx.cart.update({ where: { id: mine.id }, data: { promoCode: guest.promoCode } });
      await tx.cart.delete({ where: { id: guest.id } });
    });
  }

  async addItem(tenantId: string, cart: Cart, variantId: string, quantity: number) {
    const variant = await this.loadVariant(tenantId, variantId);
    if (!variant || !variant.isActive || !isSellable(variant.product)) throw new BadRequestException('Ce produit n’est plus disponible');
    const existing = await this.prisma.cartItem.findUnique({ where: { cartId_variantId: { cartId: cart.id, variantId } } });
    const max = await this.resellers.maxPerLine(tenantId, cart.userId);
    const wanted = Math.min(max, (existing?.quantity ?? 0) + quantity);
    const available = availableStock(variant);
    if (available <= 0) throw new BadRequestException('Ce produit est momentanément en rupture de stock');
    const finalQty = Math.min(wanted, available);
    await this.prisma.cartItem.upsert({
      where: { cartId_variantId: { cartId: cart.id, variantId } },
      create: { cartId: cart.id, variantId, quantity: finalQty },
      update: { quantity: finalQty },
    });
    await this.touch(cart.id);
    return { capped: finalQty < wanted, quantity: finalQty };
  }

  async setQuantity(tenantId: string, cart: Cart, variantId: string, quantity: number) {
    if (quantity <= 0) return this.removeItem(cart, variantId);
    const variant = await this.loadVariant(tenantId, variantId);
    const available = variant ? availableStock(variant) : 0;
    await this.prisma.cartItem.updateMany({ where: { cartId: cart.id, variantId }, data: { quantity: Math.min(quantity, await this.resellers.maxPerLine(tenantId, cart.userId), Math.max(available, 1)) } });
    await this.touch(cart.id);
  }

  async removeItem(cart: Cart, variantId: string) {
    await this.prisma.cartItem.deleteMany({ where: { cartId: cart.id, variantId } });
    await this.touch(cart.id);
  }

  async clear(cartId: string) {
    await this.prisma.cartItem.deleteMany({ where: { cartId } });
    await this.prisma.cart.update({ where: { id: cartId }, data: { promoCode: null } });
  }

  async applyPromo(tenantId: string, cart: Cart, code: string, identity: { email?: string | null; userId?: string | null }) {
    const view = await this.view(tenantId, cart, { ...identity, ignorePromo: true });
    if (view.reseller?.active && !view.reseller.allowPromoCodes) throw new BadRequestException('Les codes promo ne se cumulent pas avec le prix vendeur');
    await this.promotions.evaluate(tenantId, code, { subtotalCents: view.subtotalCents - (view.reseller?.discountCents ?? 0), ...identity }); // lève une erreur lisible
    await this.prisma.cart.update({ where: { id: cart.id }, data: { promoCode: code.trim().toUpperCase() } });
    return this.view(tenantId, { ...cart, promoCode: code.trim().toUpperCase() }, identity);
  }

  async removePromo(tenantId: string, cart: Cart, identity: { email?: string | null; userId?: string | null }) {
    await this.prisma.cart.update({ where: { id: cart.id }, data: { promoCode: null } });
    return this.view(tenantId, { ...cart, promoCode: null }, identity);
  }

  /** Vue complète du panier : lignes, alertes de stock, sous-total, remise, progression vers la livraison offerte */
  async view(tenantId: string, cart: Cart, opts: { email?: string | null; userId?: string | null; ignorePromo?: boolean } = {}) {
    const items = await this.prisma.cartItem.findMany({ where: { cartId: cart.id }, orderBy: { createdAt: 'asc' } });
    const variants = await this.prisma.productVariant.findMany({
      where: { tenantId, id: { in: items.map((i) => i.variantId) } },
      include: VARIANT_WITH_PRODUCT,
    });
    const byId = new Map<string, VariantWithProduct>(variants.map((v) => [v.id, v]));
    const userId = opts.userId ?? cart.userId;
    const maxPerLine = await this.resellers.maxPerLine(tenantId, userId);

    const lines: CartLine[] = [];
    for (const item of items) {
      const v = byId.get(item.variantId);
      if (!v) {
        await this.prisma.cartItem.delete({ where: { id: item.id } }).catch(() => undefined);
        continue;
      }
      const available = availableStock(v);
      const sellable = v.isActive && isSellable(v.product);
      // Accès revendeur suspendu entre-temps : les grosses quantités reviennent à la limite grand public
      const quantity = Math.min(item.quantity, maxPerLine);
      if (quantity !== item.quantity) await this.prisma.cartItem.update({ where: { id: item.id }, data: { quantity } });
      const issue: CartLine['issue'] = !sellable ? 'UNAVAILABLE' : available <= 0 ? 'OUT_OF_STOCK' : quantity > available ? 'REDUCED' : null;
      lines.push({
        variantId: v.id,
        productId: v.productId,
        slug: v.product.slug,
        name: v.product.name,
        variantName: v.name,
        volume: v.volume,
        sku: v.sku,
        image: presentMedia(v.product.images[0]?.media),
        unitPriceCents: v.priceCents,
        compareAtCents: v.compareAtCents,
        quantity,
        totalCents: v.priceCents * quantity,
        resellerUnitCents: null,
        weightGrams: v.weightGrams * quantity,
        available,
        issue,
      });
    }

    const payable = lines.filter((l) => !l.issue || l.issue === 'REDUCED');
    const subtotalCents = payable.reduce((s, l) => s + l.totalCents, 0);
    const weightGrams = payable.reduce((s, l) => s + l.weightGrams, 0);

    // Prix vendeur : unique par produit, appliqué dès que le minimum de commande (en nombre d'articles) est atteint
    const proPrice = (l: CartLine) => {
      const p = byId.get(l.variantId)?.resellerPriceCents;
      return p != null && p < l.unitPriceCents ? p : null;
    };
    const resellerSavingsCents = payable.reduce((s, l) => s + l.quantity * (l.unitPriceCents - (proPrice(l) ?? l.unitPriceCents)), 0);
    const reseller = await this.resellers.quote(tenantId, userId, { quantity: payable.reduce((s, l) => s + l.quantity, 0), subtotalCents, resellerSavingsCents });
    if (reseller?.active) for (const l of lines) l.resellerUnitCents = proPrice(l);
    const resellerDiscount = reseller?.discountCents ?? 0;
    const promoBlocked = !!reseller?.active && !reseller.allowPromoCodes;

    let discountCents = resellerDiscount;
    let freeShipping = false;
    let promo: { code: string; type: string; value: number } | null = null;
    let promoError: string | null = null;
    if (cart.promoCode && !opts.ignorePromo && !promoBlocked) {
      try {
        const result = await this.promotions.evaluate(tenantId, cart.promoCode, { subtotalCents: subtotalCents - resellerDiscount, email: opts.email ?? cart.email, userId });
        discountCents = resellerDiscount + result.discountCents;
        freeShipping = result.freeShipping;
        promo = { code: result.promo.code, type: result.promo.type, value: result.promo.value };
      } catch (e) {
        // Code devenu invalide (expiré, minimum non atteint…) : on le retire et on prévient
        promoError = (e as Error).message;
        await this.prisma.cart.update({ where: { id: cart.id }, data: { promoCode: null } });
      }
    }

    const afterDiscount = subtotalCents - discountCents;
    return {
      token: cart.token,
      lines,
      itemCount: lines.reduce((s, l) => s + l.quantity, 0),
      subtotalCents,
      discountCents,
      subtotalAfterDiscountCents: afterDiscount,
      weightGrams,
      promo,
      promoError,
      freeShipping,
      reseller,
      maxPerLine,
      hasIssues: lines.some((l) => l.issue),
      freeShippingProgress: freeShipping ? { reached: true, remainingCents: 0, thresholdCents: 0 } : await this.shipping.freeShippingRemaining(tenantId, afterDiscount, reseller?.shippingThresholdCents),
    };
  }

  private loadVariant(tenantId: string, id: string) {
    return this.prisma.productVariant.findFirst({ where: { id, tenantId }, include: VARIANT_WITH_PRODUCT });
  }

  private touch(cartId: string) {
    // Réinitialise la relance de panier abandonné quand la cliente modifie son panier
    return this.prisma.cart.update({ where: { id: cartId }, data: { abandonedNotifiedAt: null } });
  }
}
