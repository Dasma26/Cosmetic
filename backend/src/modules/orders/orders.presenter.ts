import type { Invoice, Order, OrderEvent, OrderItem, Refund, Shipment } from '@prisma/client';

export type FullOrder = Order & {
  items: OrderItem[];
  shipments?: Shipment[];
  events?: OrderEvent[];
  invoices?: Invoice[];
  refunds?: Refund[];
};

/** Étapes visibles par la cliente (frise de suivi) */
export const CUSTOMER_STEPS = ['PENDING_PAYMENT', 'PAID', 'PREPARING', 'SHIPPED', 'DELIVERED'] as const;

export function presentOrder(order: FullOrder, opts: { admin?: boolean } = {}) {
  const base = {
    id: order.id,
    number: order.number,
    status: order.status,
    paymentStatus: order.paymentStatus,
    currency: order.currency,
    subtotalCents: order.subtotalCents,
    discountCents: order.discountCents,
    shippingCents: order.shippingCents,
    taxCents: order.taxCents,
    totalCents: order.totalCents,
    refundedCents: order.refundedCents,
    promoCode: order.promoCode,
    reseller: order.resellerInfo,
    shippingMethodName: order.shippingMethodName,
    shippingAddress: order.shippingAddress,
    billingAddress: order.billingAddress,
    customerNote: order.customerNote,
    email: order.email,
    locale: order.locale,
    expiresAt: order.expiresAt,
    paidAt: order.paidAt,
    shippedAt: order.shippedAt,
    deliveredAt: order.deliveredAt,
    cancelledAt: order.cancelledAt,
    createdAt: order.createdAt,
    items: order.items.map((i) => ({
      id: i.id,
      productId: i.productId,
      variantId: i.variantId,
      name: i.name,
      variantName: i.variantName,
      sku: i.sku,
      imageUrl: i.imageUrl,
      unitPriceCents: i.unitPriceCents,
      quantity: i.quantity,
      totalCents: i.totalCents,
    })),
    // Suivi de colis : le lien reste disponible dans « Mes commandes »
    shipments: (order.shipments ?? []).map((s) => ({
      id: s.id,
      carrierName: s.carrierName,
      trackingNumber: s.trackingNumber,
      trackingUrl: s.trackingUrl,
      status: s.status,
      items: s.items,
      shippedAt: s.shippedAt,
      deliveredAt: s.deliveredAt,
      ...(opts.admin ? { note: s.note, carrierId: s.carrierId } : {}),
    })),
    invoices: (order.invoices ?? []).map((i) => ({ id: i.id, type: i.type, number: i.number, totalCents: i.totalCents, issuedAt: i.issuedAt })),
    timeline: buildTimeline(order),
  };
  if (!opts.admin) return base;
  return {
    ...base,
    userId: order.userId,
    internalNote: order.internalNote,
    totalWeightGrams: order.totalWeightGrams,
    stripePaymentIntentId: order.stripePaymentIntentId,
    refunds: order.refunds ?? [],
    events: order.events ?? [],
  };
}

function buildTimeline(order: FullOrder) {
  const stamps: Record<string, Date | null> = {
    PENDING_PAYMENT: order.createdAt,
    PAID: order.paidAt,
    PREPARING: order.events?.find((e) => e.type === 'STATUS' && (e.data as { to?: string })?.to === 'PREPARING')?.createdAt ?? null,
    SHIPPED: order.shippedAt,
    DELIVERED: order.deliveredAt,
  };
  const terminal = ['CANCELLED', 'REFUNDED', 'RETURNED'].includes(order.status);
  const currentIndex = CUSTOMER_STEPS.indexOf(order.status as (typeof CUSTOMER_STEPS)[number]);
  return {
    steps: CUSTOMER_STEPS.map((step, index) => ({
      step,
      at: stamps[step],
      done: terminal ? !!stamps[step] : index <= currentIndex,
      current: !terminal && index === currentIndex,
    })),
    terminal: terminal ? { status: order.status, at: order.cancelledAt ?? order.updatedAt } : null,
  };
}

export function presentOrderListItem(order: Order & { items: OrderItem[]; shipments?: Shipment[] }) {
  return {
    id: order.id,
    number: order.number,
    status: order.status,
    paymentStatus: order.paymentStatus,
    totalCents: order.totalCents,
    currency: order.currency,
    createdAt: order.createdAt,
    itemCount: order.items.reduce((s, i) => s + i.quantity, 0),
    thumbs: order.items.slice(0, 3).map((i) => ({ name: i.name, imageUrl: i.imageUrl })),
    customerName: `${(order.shippingAddress as Record<string, string>).firstName ?? ''} ${(order.shippingAddress as Record<string, string>).lastName ?? ''}`.trim(),
    email: order.email,
    city: (order.shippingAddress as Record<string, string>).city,
    shippingMethodName: order.shippingMethodName,
    hasTracking: (order.shipments?.length ?? 0) > 0,
    tracking: order.shipments?.[0] ? { carrierName: order.shipments[0].carrierName, trackingNumber: order.shipments[0].trackingNumber, trackingUrl: order.shipments[0].trackingUrl } : null,
  };
}
