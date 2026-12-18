import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, Tenant } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AddressDto, normalizeAddress, validatePostalCode } from '../../common/dto/address.dto';
import type { AuthUser } from '../../common/types';
import { nextNumber, paged, paginate, t } from '../../common/utils';
import { eur, frDate, type ExportSpec } from '../../common/utils/export-file';
import { CartService } from '../cart/cart.service';
import { stockConsumption, VARIANT_WITH_PRODUCT, VariantWithProduct } from '../cart/stock.util';
import { ProductsService } from '../catalog/products.service';
import { presentMedia } from '../media/media.presenter';
import { NotificationsService } from '../notifications/notifications.service';
import { StripeService } from '../payments/stripe.service';
import { PromotionsService } from '../promotions/promotions';
import { ShippingService } from '../shipping/shipping.service';
import { TenantsService } from '../tenants/tenants.service';
import { InvoicesService } from './invoices.service';
import type { AdminOrderQuery, CheckoutDto, RefundDto } from './orders.dto';
import { FullOrder, presentOrder, presentOrderListItem } from './orders.presenter';

const PAYMENT_WINDOW_DEFAULT_MIN = 30;

const FULL_INCLUDE = {
  items: true,
  shipments: { orderBy: { shippedAt: 'asc' } },
  invoices: { orderBy: { issuedAt: 'asc' } },
  events: { orderBy: { createdAt: 'asc' } },
  refunds: { orderBy: { createdAt: 'asc' } },
} satisfies Prisma.OrderInclude;

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly tenants: TenantsService,
    private readonly cart: CartService,
    private readonly shipping: ShippingService,
    private readonly promotions: PromotionsService,
    private readonly stripe: StripeService,
    private readonly invoices: InvoicesService,
    private readonly notifications: NotificationsService,
    private readonly products: ProductsService,
  ) {}

  // ═══════════════════════════ Paiement (commande) ════════════════════════════

  /**
   * Transforme le panier en commande « en attente de paiement » :
   *  1. vérifie compte, vacances, stock, adresse, zone de livraison et code promo ;
   *  2. réserve le stock de façon atomique (jamais de stock négatif, jamais de survente) ;
   *  3. crée le paiement Stripe et renvoie le clientSecret au front.
   * Le stock réservé est restitué si le paiement échoue ou n'aboutit pas dans le délai.
   */
  async checkout(tenant: Tenant, user: AuthUser | undefined, dto: CheckoutDto, cartToken?: string) {
    const settings = await this.tenants.getSettings(tenant.id);
    if (!this.tenants.isModuleEnabled(tenant, 'shop')) throw new ForbiddenException('La boutique en ligne est désactivée');
    if (settings.vacation.enabled) throw new ForbiddenException(this.vacationMessage(settings.vacation.message));
    if (!dto.acceptTerms) throw new BadRequestException('Vous devez accepter les conditions générales de vente');
    if (!user && !settings.checkout.guestCheckout) throw new UnauthorizedException('Connectez-vous ou créez un compte pour commander');

    const email = (user?.email ?? dto.email)?.toLowerCase();
    if (!email) throw new BadRequestException('Adresse e-mail requise');

    const cart = await this.cart.resolve(tenant.id, { userId: user?.id, token: cartToken });
    await this.cancelPendingForCart(tenant, cart.id);
    const view = await this.cart.view(tenant.id, cart, { userId: user?.id, email });
    if (!view.lines.length) throw new BadRequestException('Votre panier est vide');
    if (view.hasIssues) {
      throw new ConflictException({ message: 'Certains articles ne sont plus disponibles en quantité suffisante', issues: view.lines.filter((l) => l.issue) });
    }
    const minOrder = settings.checkout.minOrderCents ?? 0;
    if (minOrder && view.subtotalCents < minOrder) throw new BadRequestException(`Commande minimale : ${(minOrder / 100).toFixed(2).replace('.', ',')} €`);

    const shippingAddress = await this.resolveAddress(tenant.id, user?.id, dto.shippingAddressId, dto.shippingAddress, 'de livraison');
    const countries = await this.shipping.countries(tenant.id);
    if (!countries.includes(shippingAddress.country)) throw new BadRequestException('Nous ne livrons pas encore dans ce pays');
    const billingAddress =
      dto.billingSameAsShipping === false || dto.billingAddress || dto.billingAddressId
        ? await this.resolveAddress(tenant.id, user?.id, dto.billingAddressId, dto.billingAddress, 'de facturation')
        : shippingAddress;

    const options = await this.shipping.quote(tenant.id, {
      country: shippingAddress.country,
      weightGrams: view.weightGrams,
      subtotalCents: view.subtotalAfterDiscountCents,
      freeShipping: view.freeShipping,
      thresholdCents: view.reseller?.shippingThresholdCents,
    });
    const option = options.find((o) => o.id === dto.shippingRateId);
    if (!option) throw new BadRequestException('Mode de livraison indisponible pour cette adresse');

    // Commande revendeur : la facture porte la raison sociale, et les conditions appliquées sont figées
    const pro = view.reseller?.active ? view.reseller : null;
    const invoiceAddress = pro && !billingAddress.company ? { ...billingAddress, company: pro.companyName } : billingAddress;
    const totalCents = view.subtotalAfterDiscountCents + option.priceCents;
    const taxCents = this.vat(settings, totalCents);
    const locale = dto.locale && tenant.locales.includes(dto.locale) ? dto.locale : tenant.defaultLocale;
    const windowMin = settings.checkout.orderPaymentTimeoutMinutes ?? PAYMENT_WINDOW_DEFAULT_MIN;
    const variants = await this.prisma.productVariant.findMany({ where: { tenantId: tenant.id, id: { in: view.lines.map((l) => l.variantId) } }, include: VARIANT_WITH_PRODUCT });
    const variantById = new Map(variants.map((v) => [v.id, v]));
    const prefix = (settings.shop.orderPrefix as string | undefined) ?? 'CMD';
    const promoId = view.promo ? (await this.prisma.promoCode.findUnique({ where: { tenantId_code: { tenantId: tenant.id, code: view.promo.code } } }))?.id : undefined;

    const order = await this.prisma.$transaction(async (tx) => {
      const number = await nextNumber(tx, tenant.id, 'order', prefix);
      const created = await tx.order.create({
        data: {
          tenantId: tenant.id,
          number,
          userId: user?.id,
          email,
          locale,
          currency: tenant.currency,
          subtotalCents: view.subtotalCents,
          discountCents: view.discountCents,
          shippingCents: option.priceCents,
          taxCents,
          totalCents,
          promoCode: view.promo?.code,
          shippingAddress: shippingAddress as unknown as Prisma.InputJsonValue,
          billingAddress: invoiceAddress as unknown as Prisma.InputJsonValue,
          resellerId: pro?.profileId,
          resellerInfo: pro
            ? { companyName: pro.companyName, siret: pro.siret, percent: pro.percent, discountCents: pro.discountCents, tierName: pro.tierName, tierPercent: pro.tierPercent, tierDiscountCents: pro.tierDiscountCents }
            : undefined,
          shippingRateId: option.id,
          shippingMethodName: this.methodName(option.name, locale),
          totalWeightGrams: view.weightGrams,
          customerNote: dto.customerNote,
          cartId: cart.id,
          expiresAt: new Date(Date.now() + windowMin * 60_000),
          items: {
            create: view.lines.map((l) => {
              const v = variantById.get(l.variantId)!;
              return {
                productId: l.productId,
                variantId: l.variantId,
                name: l.name as Prisma.InputJsonValue,
                variantName: (l.variantName ?? {}) as Prisma.InputJsonValue,
                sku: l.sku,
                imageUrl: presentMedia(v.product.images[0]?.media)?.thumbUrl ?? l.image?.url ?? null,
                unitPriceCents: l.unitPriceCents,
                quantity: l.quantity,
                totalCents: l.totalCents,
                weightGrams: v.weightGrams,
              };
            }),
          },
          events: { create: { type: 'CREATED', data: { totalCents } } },
        },
        include: { items: true },
      });
      await this.reserveStock(tx, tenant.id, created.id, view.lines.map((l) => ({ variant: variantById.get(l.variantId)!, quantity: l.quantity })));
      if (promoId) await this.promotions.redeem(tx, promoId, { email, userId: user?.id, orderId: created.id });
      return created;
    });

    if (user?.id && dto.saveAddress && dto.shippingAddress) await this.saveToAddressBook(tenant.id, user.id, shippingAddress).catch(() => undefined);
    void this.checkLowStock(tenant.id, view.lines.map((l) => variantById.get(l.variantId)!));

    // Commande à 0 € (code promo + livraison offerte) : aucune étape de paiement
    if (totalCents === 0) {
      await this.markPaid(order.id);
      return { order: { id: order.id, number: order.number, totalCents }, payment: { required: false } };
    }

    if (!this.stripe.enabled) {
      if (!this.stripe.simulationAllowedFor(user?.role)) {
        await this.cancel(tenant.id, order.id, { refund: false, notify: false, by: 'SYSTEM', reason: 'Paiement indisponible' }).catch(() => undefined);
        throw new ServiceUnavailableException('Le paiement en ligne n’est pas encore activé sur ce site. Merci de réessayer plus tard.');
      }
      return {
        order: { id: order.id, number: order.number, totalCents },
        payment: { required: true, simulated: true, expiresAt: order.expiresAt },
      };
    }

    try {
      const intent = await this.stripe.createPaymentIntent(
        {
          amountCents: totalCents,
          currency: tenant.currency,
          description: `${tenant.name} — commande ${order.number}`,
          metadata: { type: 'order', orderId: order.id, tenantId: tenant.id, number: order.number },
          receiptEmail: undefined,
          idempotencyKey: `order_${order.id}`,
        },
        tenant.stripeAccountId,
      );
      await this.prisma.order.update({ where: { id: order.id }, data: { stripePaymentIntentId: intent.id } });
      return {
        order: { id: order.id, number: order.number, totalCents },
        payment: {
          required: true,
          clientSecret: intent.client_secret,
          publishableKey: this.stripe.publishableKey,
          stripeAccount: tenant.stripeAccountId,
          expiresAt: order.expiresAt,
        },
      };
    } catch (e) {
      await this.cancel(tenant.id, order.id, { refund: false, notify: false, by: 'SYSTEM', reason: 'Erreur de paiement' }).catch(() => undefined);
      throw e;
    }
  }

  /**
   * Paiement simulé (sans Stripe) : développement, ou démonstration par l'équipe en production
   * (PAYMENT_SIMULATION=true). Jamais pour une cliente ou un invité en production.
   */
  async simulatePayment(tenantId: string, orderId: string, user?: AuthUser) {
    if (!this.stripe.simulationAllowedFor(user?.role)) throw new ForbiddenException('Le paiement test est désactivé : le paiement en ligne doit passer par Stripe.');
    const staff = !!user && user.role !== 'CUSTOMER';
    const order = await this.prisma.order.findFirst({ where: { id: orderId, tenantId, status: 'PENDING_PAYMENT', ...(staff ? {} : { userId: user?.id ?? null }) } });
    if (!order) throw new NotFoundException('Commande introuvable');
    await this.markPaid(order.id, `sim_${order.id}`);
    return { paid: true };
  }

  /**
   * Appelé par le webhook Stripe — idempotent, même si Stripe livre l'événement deux fois en même temps.
   * `received` : montant réellement encaissé, comparé au total de la commande.
   */
  async markPaid(orderId: string, paymentIntentId?: string, received?: { amountCents: number; currency: string }) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId }, include: { items: true } });
    if (!order) return;
    if (['PAID', 'PARTIALLY_REFUNDED', 'REFUNDED'].includes(order.paymentStatus)) return;
    if (received && (received.amountCents < order.totalCents || received.currency.toUpperCase() !== order.currency.toUpperCase())) {
      this.logger.error(`Montant encaissé incohérent pour ${order.number} : ${received.amountCents} ${received.currency} au lieu de ${order.totalCents} ${order.currency}`);
      await this.prisma.orderEvent.create({ data: { orderId: order.id, type: 'PAYMENT_MISMATCH', data: { receivedCents: received.amountCents, currency: received.currency } } }).catch(() => undefined);
      await this.alertAdmins(order.tenantId, order.id, 'Montant encaissé incohérent', `La commande ${order.number} a reçu ${received.amountCents / 100} ${received.currency.toUpperCase()} au lieu du total attendu : vérifiez le paiement dans Stripe avant d'expédier.`, received.amountCents);
      return;
    }
    if (order.status === 'CANCELLED') return this.recoverCancelledPaid(order, paymentIntentId);

    const claimed = await this.prisma.$transaction(async (tx) => {
      // Verrou : une seule exécution passe (deux webhooks simultanés ne doublent ni e-mails ni ventes)
      const claim = await tx.order.updateMany({
        where: { id: order.id, status: { not: 'CANCELLED' }, paymentStatus: { notIn: ['PAID', 'PARTIALLY_REFUNDED', 'REFUNDED'] } },
        data: { paymentStatus: 'PAID' },
      });
      if (!claim.count) return false;
      await tx.order.update({
        where: { id: order.id },
        data: {
          status: 'PAID',
          paymentStatus: 'PAID',
          paidAt: new Date(),
          expiresAt: null,
          stripePaymentIntentId: paymentIntentId ?? order.stripePaymentIntentId,
          events: { create: { type: 'PAID', data: { amountCents: order.totalCents } } },
        },
      });
      for (const item of order.items) {
        if (item.productId) await tx.product.update({ where: { id: item.productId }, data: { soldCount: { increment: item.quantity } } });
      }
      if (order.cartId) {
        await tx.cartItem.deleteMany({ where: { cartId: order.cartId } });
        await tx.cart.updateMany({ where: { id: order.cartId }, data: { promoCode: null } });
      }
      return true;
    });
    if (claimed) await this.afterPaid(order.id);
  }

  /** Alerte « paiement » à l'équipe (e-mail + notification) */
  private async alertAdmins(tenantId: string, orderId: string, title: string, message: string, amountCents?: number) {
    await this.notifications.notifyAdmins(tenantId, 'admin.payment.alert', { title, message, amountCents }, { url: `/admin/commandes/${orderId}` });
  }

  async markPaymentFailed(orderId: string, reason?: string) {
    await this.prisma.order.updateMany({ where: { id: orderId, status: 'PENDING_PAYMENT' }, data: { paymentStatus: 'FAILED' } });
    await this.prisma.orderEvent.create({ data: { orderId, type: 'PAYMENT_FAILED', data: { reason: reason ?? null } } }).catch(() => undefined);
    // La cliente peut réessayer tant que la commande n'a pas expiré ; le stock reste réservé jusque-là.
  }

  /** Facture, e-mail + push de confirmation, alerte administratrice */
  private async afterPaid(orderId: string) {
    const order = await this.loadFull(orderId);
    const invoice = await this.invoices.ensureInvoice(order).catch((e) => {
      this.logger.error(`Facture impossible pour ${order.number} : ${(e as Error).message}`);
      return null;
    });
    const attachments = invoice
      ? [{ filename: `${invoice.number}.pdf`, contentBase64: (await this.invoices.getPdf(order.tenantId, invoice.id)).buffer.toString('base64'), contentType: 'application/pdf' }]
      : undefined;
    await this.notifyCustomer(order, 'order.confirmed', {}, { category: 'orders', attachments });
    await this.notifications.notifyAdmins(order.tenantId, 'admin.order.new', { order: this.templateOrder(order) }, { url: `/admin/commandes/${order.id}` });
  }

  /** Paiement reçu après expiration de la commande : on tente de ré-réserver le stock, sinon remboursement automatique */
  private async recoverCancelledPaid(order: FullOrder, paymentIntentId?: string) {
    const variants = await this.prisma.productVariant.findMany({
      where: { id: { in: order.items.map((i) => i.variantId).filter(Boolean) as string[] } },
      include: VARIANT_WITH_PRODUCT,
    });
    const byId = new Map(variants.map((v) => [v.id, v]));
    try {
      await this.prisma.$transaction(async (tx) => {
        await this.reserveStock(
          tx,
          order.tenantId,
          order.id,
          order.items.filter((i) => i.variantId && byId.has(i.variantId)).map((i) => ({ variant: byId.get(i.variantId!)!, quantity: i.quantity })),
        );
        await tx.order.update({
          where: { id: order.id },
          data: {
            status: 'PAID',
            paymentStatus: 'PAID',
            paidAt: new Date(),
            cancelledAt: null,
            stockReleased: false,
            stripePaymentIntentId: paymentIntentId ?? order.stripePaymentIntentId,
            events: { create: { type: 'PAID', data: { recovered: true } } },
          },
        });
      });
      await this.afterPaid(order.id);
    } catch {
      this.logger.warn(`Paiement tardif sur ${order.number} : stock épuisé, remboursement automatique`);
      await this.prisma.order.update({ where: { id: order.id }, data: { paymentStatus: 'PAID', paidAt: new Date(), stripePaymentIntentId: paymentIntentId ?? order.stripePaymentIntentId } });
      await this.refundInternal(order.id, { reason: 'Stock épuisé après expiration du délai de paiement', restock: false });
    }
  }

  // ═══════════════════════════ Stock ══════════════════════════════════════════

  /** Réservation atomique : la décrémentation échoue si le stock est insuffisant */
  private async reserveStock(tx: Prisma.TransactionClient, tenantId: string, orderId: string, lines: { variant: VariantWithProduct; quantity: number }[]) {
    const needed = new Map<string, number>();
    for (const { variant, quantity } of lines) {
      for (const c of stockConsumption(variant, quantity)) needed.set(c.variantId, (needed.get(c.variantId) ?? 0) + c.quantity);
    }
    for (const [variantId, quantity] of needed) {
      const res = await tx.productVariant.updateMany({ where: { id: variantId, tenantId, stock: { gte: quantity } }, data: { stock: { decrement: quantity } } });
      if (res.count === 0) throw new ConflictException({ message: 'Un article de votre panier vient d’être épuisé. Merci de vérifier votre panier.', variantId });
      await tx.stockMovement.create({ data: { tenantId, variantId, delta: -quantity, reason: 'ORDER', orderId } });
    }
  }

  /** Restitue le stock réservé par la commande (annulation, échec, expiration) — idempotent */
  private async releaseStock(tx: Prisma.TransactionClient, order: { id: string; tenantId: string; stockReleased: boolean }): Promise<string[]> {
    if (order.stockReleased) return [];
    const moves = await tx.stockMovement.findMany({ where: { orderId: order.id, reason: 'ORDER' } });
    for (const m of moves) {
      await tx.productVariant.update({ where: { id: m.variantId }, data: { stock: { increment: -m.delta } } });
      await tx.stockMovement.create({ data: { tenantId: order.tenantId, variantId: m.variantId, delta: -m.delta, reason: 'CANCEL', orderId: order.id } });
    }
    await tx.order.update({ where: { id: order.id }, data: { stockReleased: true } });
    await this.promotions.release(tx, order.id);
    return moves.map((m) => m.variantId);
  }

  private async checkLowStock(tenantId: string, variants: VariantWithProduct[]) {
    try {
      const ids = new Set(variants.flatMap((v) => (v.product.type === 'KIT' && v.product.kitItems.length ? v.product.kitItems.map((k) => k.variantId) : [v.id])));
      const fresh = await this.prisma.productVariant.findMany({ where: { id: { in: [...ids] } }, include: { product: { select: { name: true } } } });
      for (const v of fresh) {
        if (v.stock <= v.lowStockThreshold) {
          await this.notifications.notifyAdmins(
            tenantId,
            'admin.stock.low',
            { productName: `${t(v.product.name, 'fr')}${v.volume ? ` ${v.volume}` : ''}`, stock: v.stock, sku: v.sku },
            { url: '/admin/produits' },
          );
        }
      }
    } catch (e) {
      this.logger.warn(`Alerte stock bas ignorée : ${(e as Error).message}`);
    }
  }

  private async notifyRestocked(tenantId: string, variantIds: string[]) {
    for (const id of new Set(variantIds)) {
      const v = await this.prisma.productVariant.findUnique({ where: { id }, select: { stock: true } });
      if (v && v.stock > 0) await this.products.notifyBackInStock(tenantId, id).catch(() => undefined);
    }
  }

  // ═══════════════════════════ Annulation & remboursement ═════════════════════

  async cancel(tenantId: string, orderId: string, opts: { refund: boolean; notify: boolean; by: 'CUSTOMER' | 'ADMIN' | 'SYSTEM'; reason?: string; actorId?: string }) {
    const order = await this.prisma.order.findFirst({ where: { id: orderId, tenantId }, include: { items: true } });
    if (!order) throw new NotFoundException('Commande introuvable');
    if (['CANCELLED', 'REFUNDED', 'RETURNED'].includes(order.status)) throw new BadRequestException('Cette commande est déjà annulée');
    if (['SHIPPED', 'DELIVERED'].includes(order.status)) throw new BadRequestException('Commande déjà expédiée : utilisez un retour ou un remboursement');

    const wasPaid = ['PAID', 'PARTIALLY_REFUNDED'].includes(order.paymentStatus);
    if (!wasPaid && order.stripePaymentIntentId) {
      const tenant = await this.tenants.getById(tenantId);
      await this.stripe.cancelPaymentIntent(order.stripePaymentIntentId, tenant.stripeAccountId);
    }

    const restockedVariants = await this.prisma.$transaction(async (tx) => {
      // Verrou : deux annulations simultanées (double clic, deux onglets) ne remboursent pas deux fois
      const claim = await tx.order.updateMany({ where: { id: order.id, status: order.status }, data: { status: 'CANCELLED' } });
      if (!claim.count) throw new ConflictException('Cette commande vient d’être modifiée. Actualisez la page.');
      const variantIds = await this.releaseStock(tx, order);
      await tx.order.update({
        where: { id: order.id },
        data: {
          status: 'CANCELLED',
          cancelledAt: new Date(),
          expiresAt: null,
          paymentStatus: wasPaid ? order.paymentStatus : order.paymentStatus === 'PENDING' ? 'FAILED' : order.paymentStatus,
          events: { create: { type: 'CANCELLED', userId: opts.actorId, data: { by: opts.by, reason: opts.reason ?? null } } },
        },
      });
      if (wasPaid) {
        for (const item of order.items) {
          if (item.productId) await tx.product.update({ where: { id: item.productId }, data: { soldCount: { decrement: item.quantity } } });
        }
      }
      return variantIds;
    });
    await this.notifyRestocked(tenantId, restockedVariants);

    let refundFailed = false;
    if (wasPaid && opts.refund) {
      try {
        await this.refundInternal(order.id, { reason: opts.reason ?? 'Annulation', restock: false, actorId: opts.actorId, silent: true });
      } catch (e) {
        // La commande reste annulée : l'équipe est prévenue pour rembourser à la main (bouton « Rembourser »)
        refundFailed = true;
        const msg = (e as Error).message;
        this.logger.error(`Remboursement automatique impossible pour ${order.number} : ${msg}`);
        await this.prisma.orderEvent.create({ data: { orderId: order.id, type: 'REFUND_FAILED', data: { reason: msg.slice(0, 300) } } }).catch(() => undefined);
        await this.alertAdmins(tenantId, order.id, `Remboursement à faire : ${order.number}`, `La commande ${order.number} a été annulée mais le remboursement automatique a échoué (${msg}). Remboursez-la depuis sa fiche.`, order.totalCents - order.refundedCents);
        if (opts.by === 'ADMIN') throw new ServiceUnavailableException(`Commande annulée, mais le remboursement a échoué : ${msg}. Réessayez avec le bouton « Rembourser ».`);
      }
    }

    const full = await this.loadFull(order.id);
    if (opts.notify && order.paidAt) {
      await this.notifyCustomer(full, 'order.cancelled', { reason: opts.reason, refundPending: refundFailed }, { category: 'orders' });
    }
    if (opts.by === 'CUSTOMER') {
      await this.notifications.notifyAdmins(tenantId, 'admin.order.cancelled', { order: this.templateOrder(full), reason: opts.reason }, { url: `/admin/commandes/${order.id}` });
    }
    return presentOrder(full, { admin: opts.by === 'ADMIN' });
  }

  async customerCancel(tenantId: string, userId: string, orderId: string, reason?: string) {
    const order = await this.prisma.order.findFirst({ where: { id: orderId, tenantId, userId } });
    if (!order) throw new NotFoundException('Commande introuvable');
    if (!['PENDING_PAYMENT', 'PAID'].includes(order.status)) {
      throw new BadRequestException('Cette commande est déjà en préparation ou expédiée. Contactez-nous pour toute demande.');
    }
    return this.cancel(tenantId, orderId, { refund: true, notify: true, by: 'CUSTOMER', reason });
  }

  async refund(tenantId: string, orderId: string, dto: RefundDto, actorId?: string) {
    const order = await this.prisma.order.findFirst({ where: { id: orderId, tenantId } });
    if (!order) throw new NotFoundException('Commande introuvable');
    await this.refundInternal(order.id, { amountCents: dto.amountCents, reason: dto.reason, restock: !!dto.restock, actorId });
    return presentOrder(await this.loadFull(order.id), { admin: true });
  }

  private async refundInternal(orderId: string, opts: { amountCents?: number; reason?: string; restock: boolean; actorId?: string; silent?: boolean }) {
    const order = await this.prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
    if (!['PAID', 'PARTIALLY_REFUNDED'].includes(order.paymentStatus)) throw new BadRequestException('Aucun paiement à rembourser');
    const remaining = order.totalCents - order.refundedCents;
    const amount = Math.min(opts.amountCents ?? remaining, remaining);
    if (amount <= 0) throw new BadRequestException('Cette commande est déjà intégralement remboursée');

    const tenant = await this.tenants.getById(order.tenantId);
    const refundedTotal = order.refundedCents + amount;
    // Verrou optimiste : un seul remboursement à la fois (double clic, annulation simultanée…)
    const claim = await this.prisma.order.updateMany({ where: { id: order.id, refundedCents: order.refundedCents }, data: { refundedCents: refundedTotal } });
    if (!claim.count) throw new ConflictException('Un remboursement est déjà en cours sur cette commande. Actualisez la page.');

    let stripeRefundId: string | null = null;
    if (order.stripePaymentIntentId && !order.stripePaymentIntentId.startsWith('sim_')) {
      try {
        if (!this.stripe.enabled) throw new ServiceUnavailableException('Stripe n’est pas configuré sur le serveur');
        const refund = await this.stripe.refund(order.stripePaymentIntentId, amount, { orderId: order.id, nonce: String(order.refundedCents) }, tenant.stripeAccountId);
        stripeRefundId = refund.id;
      } catch (e) {
        // Rien n'a été remboursé : on libère le verrou
        await this.prisma.order.updateMany({ where: { id: order.id, refundedCents: refundedTotal }, data: { refundedCents: order.refundedCents } });
        throw e;
      }
    }

    const full = refundedTotal >= order.totalCents;
    const restocked = await this.prisma.$transaction(async (tx) => {
      await tx.refund.create({ data: { orderId: order.id, amountCents: amount, reason: opts.reason, stripeRefundId, restock: opts.restock } });
      await tx.order.update({
        where: { id: order.id },
        data: {
          refundedCents: refundedTotal,
          paymentStatus: full ? 'REFUNDED' : 'PARTIALLY_REFUNDED',
          ...(full && order.status !== 'CANCELLED' ? { status: 'REFUNDED' } : {}),
          events: { create: { type: 'REFUNDED', userId: opts.actorId, data: { amountCents: amount, reason: opts.reason ?? null, restock: opts.restock } } },
        },
      });
      return opts.restock ? this.releaseStock(tx, order) : [];
    });
    await this.notifyRestocked(order.tenantId, restocked);

    const fresh = await this.loadFull(order.id);
    await this.invoices.createCreditNote(fresh, amount).catch((e) => this.logger.error(`Avoir impossible : ${(e as Error).message}`));
    if (!opts.silent) await this.notifyCustomer(fresh, 'order.refunded', { amountCents: amount }, { category: 'orders' });
  }

  /**
   * Webhook `charge.refunded` : remboursement fait directement depuis le tableau de bord Stripe.
   * Nos propres remboursements sont déjà comptés (verrou posé avant l'appel à Stripe) : seul l'écart est enregistré.
   * Renvoie true si le paiement appartient à une commande.
   */
  async syncStripeRefund(paymentIntentId: string, refundedOnStripeCents: number): Promise<boolean> {
    const order = await this.prisma.order.findUnique({ where: { stripePaymentIntentId: paymentIntentId } });
    if (!order) return false;
    const delta = Math.min(refundedOnStripeCents, order.totalCents) - order.refundedCents;
    if (delta <= 0) return true;
    const refundedTotal = order.refundedCents + delta;
    const full = refundedTotal >= order.totalCents;
    const done = await this.prisma.$transaction(async (tx) => {
      const claim = await tx.order.updateMany({ where: { id: order.id, refundedCents: order.refundedCents }, data: { refundedCents: refundedTotal } });
      if (!claim.count) return false;
      await tx.refund.create({ data: { orderId: order.id, amountCents: delta, reason: 'Remboursement fait depuis Stripe' } });
      await tx.order.update({
        where: { id: order.id },
        data: {
          paymentStatus: full ? 'REFUNDED' : 'PARTIALLY_REFUNDED',
          ...(full && !['CANCELLED', 'RETURNED'].includes(order.status) ? { status: 'REFUNDED' } : {}),
          events: { create: { type: 'REFUNDED', data: { amountCents: delta, reason: 'Remboursement fait depuis Stripe', external: true } } },
        },
      });
      return true;
    });
    if (!done) return true;
    const fresh = await this.loadFull(order.id);
    await this.invoices.createCreditNote(fresh, delta).catch((e) => this.logger.error(`Avoir impossible : ${(e as Error).message}`));
    await this.notifyCustomer(fresh, 'order.refunded', { amountCents: delta }, { category: 'orders' });
    return true;
  }

  /** Webhook `charge.dispute.created` : contestation bancaire (chargeback) → alerte immédiate */
  async onDispute(paymentIntentId: string, amountCents: number, reason: string): Promise<boolean> {
    const order = await this.prisma.order.findUnique({ where: { stripePaymentIntentId: paymentIntentId } });
    if (!order) return false;
    await this.prisma.orderEvent.create({ data: { orderId: order.id, type: 'DISPUTE_OPENED', data: { amountCents, reason } } });
    await this.alertAdmins(
      order.tenantId,
      order.id,
      `Paiement contesté : ${order.number}`,
      `La cliente a contesté le paiement auprès de sa banque (motif : ${reason}). Répondez depuis le tableau de bord Stripe avant la date limite, avec la preuve d'expédition et la facture.`,
      amountCents,
    );
    return true;
  }

  /** Libère le stock des commandes jamais payées (tâche planifiée toutes les 5 minutes) */
  async expirePending(): Promise<number> {
    const stale = await this.prisma.order.findMany({ where: { status: 'PENDING_PAYMENT', expiresAt: { lt: new Date() } }, select: { id: true, tenantId: true } });
    for (const o of stale) {
      await this.cancel(o.tenantId, o.id, { refund: false, notify: false, by: 'SYSTEM', reason: 'Délai de paiement dépassé' }).catch((e) =>
        this.logger.warn(`Expiration de ${o.id} impossible : ${(e as Error).message}`),
      );
    }
    return stale.length;
  }

  private async cancelPendingForCart(tenant: Tenant, cartId: string) {
    const pending = await this.prisma.order.findMany({ where: { tenantId: tenant.id, cartId, status: 'PENDING_PAYMENT' }, select: { id: true } });
    for (const o of pending) await this.cancel(tenant.id, o.id, { refund: false, notify: false, by: 'SYSTEM', reason: 'Nouvelle tentative de paiement' }).catch(() => undefined);
  }

  // ═══════════════════════════ Statuts (admin) ════════════════════════════════

  async setStatus(tenantId: string, orderId: string, status: 'PREPARING' | 'DELIVERED' | 'RETURNED', actorId?: string) {
    const order = await this.prisma.order.findFirst({ where: { id: orderId, tenantId } });
    if (!order) throw new NotFoundException('Commande introuvable');
    const allowed: Record<string, string[]> = { PREPARING: ['PAID'], DELIVERED: ['SHIPPED', 'PREPARING'], RETURNED: ['DELIVERED', 'SHIPPED'] };
    if (!allowed[status].includes(order.status)) throw new BadRequestException(`Passage impossible de « ${order.status} » à « ${status} »`);

    await this.prisma.order.update({
      where: { id: order.id },
      data: {
        status,
        ...(status === 'DELIVERED' ? { deliveredAt: new Date() } : {}),
        events: { create: { type: 'STATUS', userId: actorId, data: { from: order.status, to: status } } },
      },
    });
    if (status === 'DELIVERED') await this.prisma.shipment.updateMany({ where: { orderId: order.id, status: { not: 'DELIVERED' } }, data: { status: 'DELIVERED', deliveredAt: new Date() } });
    const full = await this.loadFull(order.id);
    if (status === 'PREPARING') await this.notifyCustomer(full, 'order.preparing', {}, { category: 'orders' });
    if (status === 'DELIVERED') await this.notifyCustomer(full, 'order.delivered', {}, { category: 'orders' });
    return presentOrder(full, { admin: true });
  }

  async setInternalNote(tenantId: string, orderId: string, internalNote: string) {
    const res = await this.prisma.order.updateMany({ where: { id: orderId, tenantId }, data: { internalNote } });
    if (!res.count) throw new NotFoundException('Commande introuvable');
    return { ok: true };
  }

  // ═══════════════════════════ Consultation ═══════════════════════════════════

  async listForUser(tenantId: string, userId: string, page?: number, pageSize?: number) {
    const p = paginate(page, pageSize ?? 10);
    const where = { tenantId, userId, status: { not: 'PENDING_PAYMENT' as const } };
    const [rows, total] = await Promise.all([
      this.prisma.order.findMany({ where, include: { items: true, shipments: true }, orderBy: { createdAt: 'desc' }, skip: p.skip, take: p.take }),
      this.prisma.order.count({ where }),
    ]);
    return paged(rows.map(presentOrderListItem), total, p.page, p.pageSize);
  }

  async getForUser(tenantId: string, userId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({ where: { id: orderId, tenantId, userId }, include: FULL_INCLUDE });
    if (!order) throw new NotFoundException('Commande introuvable');
    return presentOrder(order);
  }

  /** Suivi pour un achat invité (numéro + e-mail) */
  async track(tenantId: string, number: string, email: string) {
    const order = await this.prisma.order.findFirst({ where: { tenantId, number: number.trim().toUpperCase(), email: email.trim().toLowerCase() }, include: FULL_INCLUDE });
    if (!order) throw new NotFoundException('Aucune commande ne correspond à ces informations');
    return presentOrder(order);
  }

  async requestReturn(tenantId: string, userId: string, orderId: string, reason: string) {
    const order = await this.prisma.order.findFirst({ where: { id: orderId, tenantId, userId } });
    if (!order) throw new NotFoundException('Commande introuvable');
    if (!['SHIPPED', 'DELIVERED'].includes(order.status)) throw new BadRequestException('Cette commande ne peut pas faire l’objet d’un retour');
    const settings = await this.tenants.getSettings(tenantId);
    const days = (settings.shop.returnPolicyDays as number | undefined) ?? 14;
    const since = order.deliveredAt ?? order.shippedAt ?? order.createdAt;
    if (Date.now() - since.getTime() > days * 86_400_000) throw new BadRequestException(`Le délai de retour de ${days} jours est dépassé`);

    const shipping = order.shippingAddress as Record<string, string>;
    await this.prisma.$transaction([
      this.prisma.orderEvent.create({ data: { orderId, type: 'RETURN_REQUESTED', userId, data: { reason } } }),
      this.prisma.contactMessage.create({
        data: { tenantId, name: `${shipping.firstName} ${shipping.lastName}`, email: order.email, phone: shipping.phone, subject: `Demande de retour — ${order.number}`, message: reason },
      }),
    ]);
    await this.notifications.notifyAdmins(
      tenantId,
      'admin.contact.new',
      { name: `${shipping.firstName} ${shipping.lastName}`, email: order.email, phone: shipping.phone, subject: `Demande de retour — ${order.number}`, message: reason },
      { url: `/admin/commandes/${orderId}` },
    );
    return { requested: true };
  }

  // ─── Admin ─────────────────────────────────────────────────────────────────

  async adminList(tenantId: string, q: AdminOrderQuery) {
    const p = paginate(q.page, q.pageSize ?? 20);
    const where = this.adminWhere(tenantId, q);
    const [rows, total, counts] = await Promise.all([
      this.prisma.order.findMany({
        where,
        include: { items: true, shipments: true },
        orderBy: q.toShip ? { createdAt: 'asc' } : { createdAt: 'desc' },
        skip: p.skip,
        take: p.take,
      }),
      this.prisma.order.count({ where }),
      this.prisma.order.groupBy({ by: ['status'], where: { tenantId, status: { not: 'PENDING_PAYMENT' } }, _count: { _all: true } }),
    ]);
    return {
      ...paged(rows.map(presentOrderListItem), total, p.page, p.pageSize),
      statusCounts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])),
    };
  }

  /** Liste « À expédier » : prioritaire sur le tableau de bord */
  async toShip(tenantId: string) {
    const rows = await this.prisma.order.findMany({
      where: { tenantId, status: { in: ['PAID', 'PREPARING'] } },
      include: { items: true, shipments: true },
      orderBy: { paidAt: 'asc' },
    });
    return rows.map((o) => ({ ...presentOrderListItem(o), paidAt: o.paidAt, waitingHours: o.paidAt ? Math.round((Date.now() - o.paidAt.getTime()) / 3_600_000) : 0 }));
  }

  async adminGet(tenantId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({ where: { id: orderId, tenantId }, include: FULL_INCLUDE });
    if (!order) throw new NotFoundException('Commande introuvable');
    const customer = order.userId
      ? await this.prisma.user.findUnique({ where: { id: order.userId }, select: { id: true, firstName: true, lastName: true, email: true, phone: true, createdAt: true } })
      : null;
    const ordersCount = await this.prisma.order.count({ where: { tenantId, email: order.email, paymentStatus: { in: ['PAID', 'PARTIALLY_REFUNDED', 'REFUNDED'] } } });
    return { ...presentOrder(order, { admin: true }), customer, customerOrdersCount: ordersCount };
  }

  async pickingSlip(tenantId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({ where: { id: orderId, tenantId }, include: { items: true } });
    if (!order) throw new NotFoundException('Commande introuvable');
    return { buffer: await this.invoices.renderPickingSlip(order), filename: `bon-preparation-${order.number}.pdf` };
  }

  async exportCsv(tenantId: string, q: AdminOrderQuery): Promise<ExportSpec> {
    const found = await this.prisma.order.findMany({ where: this.adminWhere(tenantId, q), include: { items: true, invoices: true }, orderBy: { createdAt: 'desc' }, take: 10_000 });
    const rows = found.map((o) => {
      const a = o.shippingAddress as Record<string, string>;
      return {
        Numero: o.number,
        Date: o.createdAt,
        Statut: o.status,
        Paiement: o.paymentStatus,
        Client: `${a.firstName} ${a.lastName}`,
        Email: o.email,
        Ville: a.city,
        Pays: a.country,
        'Sous-total (EUR)': (o.subtotalCents / 100).toFixed(2),
        'Remise (EUR)': (o.discountCents / 100).toFixed(2),
        'Livraison (EUR)': (o.shippingCents / 100).toFixed(2),
        'TVA incluse (EUR)': (o.taxCents / 100).toFixed(2),
        'Total (EUR)': (o.totalCents / 100).toFixed(2),
        'Rembourse (EUR)': (o.refundedCents / 100).toFixed(2),
        Code_promo: o.promoCode ?? '',
        Revendeur: (o.resellerInfo as { companyName?: string } | null)?.companyName ?? '',
        Facture: o.invoices.find((i) => i.type === 'INVOICE')?.number ?? '',
        Articles: o.items.map((i) => `${i.quantity}× ${t(i.name, 'fr')} (${i.sku})`).join(' | '),
      };
    });
    const collected = found.filter((o) => ['PAID', 'REFUNDED', 'PARTIALLY_REFUNDED'].includes(o.paymentStatus as string));
    const total = collected.reduce((a, o) => a + o.totalCents, 0);
    const refunded = found.reduce((a, o) => a + o.refundedCents, 0);
    const STATUS_FR: Record<string, string> = { PENDING_PAYMENT: 'En attente', PAID: 'Payée', PREPARING: 'En préparation', SHIPPED: 'Expédiée', DELIVERED: 'Livrée', CANCELLED: 'Annulée', REFUNDED: 'Remboursée', RETURNED: 'Retournée' };
    const PAY_FR: Record<string, string> = { PENDING: 'En attente', PAID: 'Payée', FAILED: 'Échec', REFUNDED: 'Remboursée', PARTIALLY_REFUNDED: 'Remb. partiel' };
    const filters = [q.toShip ? 'À expédier' : '', q.status ? `Statut : ${STATUS_FR[q.status] ?? q.status}` : '', q.paymentStatus ? `Paiement : ${PAY_FR[q.paymentStatus] ?? q.paymentStatus}` : '', q.from ? `Depuis le ${frDate(q.from)}` : '', q.to ? `Jusqu'au ${frDate(q.to)}` : '', q.q ? `Recherche « ${q.q} »` : ''].filter(Boolean);
    return {
      rows,
      pdf: {
        title: 'Commandes',
        landscape: true,
        subtitle: filters.length ? filters.join(' · ') : 'Toutes les commandes',
        summary: [
          { label: 'Commandes', value: String(found.length) },
          { label: 'Encaissé TTC', value: eur(total / 100) },
          { label: 'Remboursé', value: eur(refunded / 100) },
        ],
        columns: [
          { key: 'Numero', label: 'N°', w: 1.7 },
          { key: 'Date', label: 'Date', w: 1.5, fmt: (v) => frDate(v, true) },
          { key: 'Client', label: 'Cliente', w: 2 },
          { key: 'Ville', label: 'Ville', w: 1.3 },
          { key: 'Statut', label: 'Statut', w: 1.3, fmt: (v) => STATUS_FR[String(v)] ?? String(v) },
          { key: 'Paiement', label: 'Paiement', w: 1.2, fmt: (v) => PAY_FR[String(v)] ?? String(v) },
          { key: 'Livraison (EUR)', label: 'Livraison', w: 1, align: 'right', fmt: (v) => eur(v) },
          { key: 'Remise (EUR)', label: 'Remise', w: 1, align: 'right', fmt: (v) => eur(v) },
          { key: 'Total (EUR)', label: 'Total TTC', w: 1.2, align: 'right', fmt: (v) => eur(v) },
        ],
      },
    };
  }

  // ═══════════════════════════ Utilitaires partagés ═══════════════════════════

  loadFull(orderId: string): Promise<FullOrder> {
    return this.prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: FULL_INCLUDE });
  }

  orderUrlPath(order: { id: string; userId: string | null; number: string; email: string }) {
    return order.userId ? `/compte/commandes/${order.id}` : `/suivi?number=${encodeURIComponent(order.number)}&email=${encodeURIComponent(order.email)}`;
  }

  /** Version « modèle d'e-mail » d'une commande */
  templateOrder(order: FullOrder) {
    return { ...order, items: order.items };
  }

  /** Envoie un message à la cliente de la commande, dans sa langue */
  async notifyCustomer(order: FullOrder, key: string, extra: Record<string, unknown>, opts: { category: string; attachments?: { filename: string; contentBase64: string; contentType?: string }[] }) {
    const shipping = order.shippingAddress as Record<string, string>;
    const path = this.orderUrlPath(order);
    await this.notifications.notify(
      order.tenantId,
      key,
      { userId: order.userId, email: order.email, locale: order.locale, name: shipping.firstName },
      {
        customer: { firstName: shipping.firstName, lastName: shipping.lastName, email: order.email },
        order: this.templateOrder(order),
        orderUrl: await this.tenants.webUrl(order.tenantId, path),
        ...extra,
      },
      { category: opts.category, url: path, attachments: opts.attachments },
    );
  }

  private adminWhere(tenantId: string, q: AdminOrderQuery): Prisma.OrderWhereInput {
    const search = q.q?.trim();
    return {
      tenantId,
      // Les commandes jamais payées n'encombrent pas la liste, sauf demande explicite
      ...(q.status ? { status: q.status as Prisma.EnumOrderStatusFilter['equals'] } : { status: { not: 'PENDING_PAYMENT' } }),
      ...(q.toShip ? { status: { in: ['PAID', 'PREPARING'] } } : {}),
      ...(q.paymentStatus ? { paymentStatus: q.paymentStatus as Prisma.EnumPaymentStatusFilter['equals'] } : {}),
      ...(q.from || q.to ? { createdAt: { ...(q.from ? { gte: new Date(q.from) } : {}), ...(q.to ? { lte: new Date(q.to) } : {}) } } : {}),
      ...(search
        ? {
            OR: [
              { number: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
              { shipments: { some: { trackingNumber: { contains: search, mode: 'insensitive' } } } },
              { shippingAddress: { path: ['lastName'], string_contains: search } },
            ],
          }
        : {}),
    };
  }

  private async resolveAddress(tenantId: string, userId: string | undefined, id: string | undefined, inline: AddressDto | undefined, label: string) {
    if (id) {
      if (!userId) throw new UnauthorizedException();
      const saved = await this.prisma.address.findFirst({ where: { id, userId, tenantId } });
      if (!saved) throw new NotFoundException(`Adresse ${label} introuvable`);
      return normalizeAddress({ ...saved, civility: saved.civility ?? undefined, company: saved.company ?? undefined, line2: saved.line2 ?? undefined, region: saved.region ?? undefined, instructions: saved.instructions ?? undefined });
    }
    if (inline) {
      const error = validatePostalCode(inline.country, inline.postalCode);
      if (error) throw new BadRequestException(error);
      return normalizeAddress(inline);
    }
    throw new BadRequestException(`Adresse ${label} manquante`);
  }

  private async saveToAddressBook(tenantId: string, userId: string, a: ReturnType<typeof normalizeAddress>) {
    const duplicate = await this.prisma.address.findFirst({ where: { tenantId, userId, line1: a.line1, postalCode: a.postalCode, lastName: a.lastName } });
    if (duplicate) return;
    const isFirst = (await this.prisma.address.count({ where: { userId } })) === 0;
    await this.prisma.address.create({
      data: { tenantId, userId, label: 'Domicile', ...a, civility: a.civility ?? undefined, isDefaultShipping: isFirst, isDefaultBilling: isFirst },
    });
  }

  private vat(settings: Awaited<ReturnType<TenantsService['getSettings']>>, totalCents: number) {
    if (settings.tax.regime !== 'STANDARD') return 0;
    const rate = settings.tax.defaultRatePercent;
    return Math.round((totalCents * rate) / (100 + rate));
  }

  private methodName(name: unknown, locale: string) {
    return t(name, locale);
  }

  private vacationMessage(message?: Record<string, string>) {
    return message ? t(message, 'fr') : 'La boutique est en vacances. Revenez bientôt !';
  }
}
