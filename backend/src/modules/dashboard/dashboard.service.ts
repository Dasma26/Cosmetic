import { Injectable } from '@nestjs/common';
import { DateTime } from 'luxon';
import { PrismaService } from '../../prisma/prisma.service';
import { TenantsService } from '../tenants/tenants.service';
import { BookingService } from '../booking/booking.service';
import { t } from '../../common/utils';

export type DashboardRange = '7d' | '30d' | '90d' | '12m';

const PAID = ['PAID', 'PREPARING', 'SHIPPED', 'DELIVERED'] as const;

const pct = (current: number, previous: number) => (previous === 0 ? (current > 0 ? null : 0) : Math.round(((current - previous) / previous) * 1000) / 10);

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantsService,
    private readonly booking: BookingService,
  ) {}

  private period(range: DashboardRange, zone: string) {
    const end = DateTime.now().setZone(zone).endOf('day');
    const start =
      range === '7d' ? end.minus({ days: 6 }).startOf('day') : range === '90d' ? end.minus({ days: 89 }).startOf('day') : range === '12m' ? end.minus({ months: 11 }).startOf('month') : end.minus({ days: 29 }).startOf('day');
    const length = end.toMillis() - start.toMillis();
    return { start, end, prevStart: start.minus({ milliseconds: length + 1 }), prevEnd: start.minus({ milliseconds: 1 }), byMonth: range === '12m' };
  }

  /** Tableau de bord complet : chiffres clés, à traiter aujourd'hui, courbes, meilleurs produits */
  async overview(tenantId: string, range: DashboardRange = '30d') {
    const tenant = await this.tenants.getById(tenantId);
    const zone = tenant.timezone;
    const p = this.period(range, zone);
    const orderWhere = (from: DateTime, to: DateTime) => ({ tenantId, status: { in: [...PAID] }, paidAt: { gte: from.toJSDate(), lte: to.toJSDate() } });

    const [orders, prevOrders, appointments, prevAppointments, newCustomers, prevCustomers, newSubscribers, apptPayments, prevApptCents] = await Promise.all([
      this.prisma.order.findMany({ where: orderWhere(p.start, p.end), select: { paidAt: true, totalCents: true, refundedCents: true }, take: 50_000 }),
      this.prisma.order.aggregate({ where: orderWhere(p.prevStart, p.prevEnd), _sum: { totalCents: true, refundedCents: true }, _count: { _all: true } }),
      this.prisma.appointment.findMany({ where: { tenantId, status: { in: ['CONFIRMED', 'COMPLETED'] }, startAt: { gte: p.start.toJSDate(), lte: p.end.toJSDate() } }, select: { startAt: true, status: true, priceCents: true }, take: 50_000 }),
      this.prisma.appointment.count({ where: { tenantId, status: { in: ['CONFIRMED', 'COMPLETED'] }, startAt: { gte: p.prevStart.toJSDate(), lte: p.prevEnd.toJSDate() } } }),
      this.prisma.user.count({ where: { tenantId, role: 'CUSTOMER', createdAt: { gte: p.start.toJSDate(), lte: p.end.toJSDate() } } }),
      this.prisma.user.count({ where: { tenantId, role: 'CUSTOMER', createdAt: { gte: p.prevStart.toJSDate(), lte: p.prevEnd.toJSDate() } } }),
      this.prisma.newsletterSubscriber.count({ where: { tenantId, status: 'SUBSCRIBED', confirmedAt: { gte: p.start.toJSDate(), lte: p.end.toJSDate() } } }),
      this.appointmentPayments(tenantId, p.start.toJSDate(), p.end.toJSDate()),
      this.appointmentCents(tenantId, p.prevStart.toJSDate(), p.prevEnd.toJSDate()),
    ]);

    // Chiffre d'affaires = encaissements : boutique (net des remboursements) + rendez-vous (en ligne net + salon)
    const shopRevenue = orders.reduce((s, o) => s + o.totalCents - o.refundedCents, 0);
    const appointmentRevenue = apptPayments.reduce((s, x) => s + x.cents, 0);
    const revenue = shopRevenue + appointmentRevenue;
    const prevRevenue = (prevOrders._sum.totalCents ?? 0) - (prevOrders._sum.refundedCents ?? 0) + prevApptCents;

    // Courbes : un point par jour (ou par mois sur 12 mois), tous les jours présents même à zéro
    const unit = p.byMonth ? 'month' : 'day';
    const keyOf = (d: Date) => DateTime.fromJSDate(d, { zone }).startOf(unit).toISODate()!;
    const series = new Map<string, { date: string; revenueCents: number; shopCents: number; appointmentCents: number; orders: number; appointments: number }>();
    for (let d = p.start.startOf(unit); d <= p.end; d = d.plus({ [unit]: 1 })) series.set(d.toISODate()!, { date: d.toISODate()!, revenueCents: 0, shopCents: 0, appointmentCents: 0, orders: 0, appointments: 0 });
    for (const o of orders) {
      const row = series.get(keyOf(o.paidAt!));
      if (row) {
        row.revenueCents += o.totalCents - o.refundedCents;
        row.shopCents += o.totalCents - o.refundedCents;
        row.orders += 1;
      }
    }
    for (const x of apptPayments) {
      const row = series.get(keyOf(x.at));
      if (row) {
        row.revenueCents += x.cents;
        row.appointmentCents += x.cents;
      }
    }
    for (const a of appointments) {
      const row = series.get(keyOf(a.startAt));
      if (row) row.appointments += 1;
    }

    const [topProducts, today, toProcess] = await Promise.all([this.topProducts(tenantId, p.start.toJSDate(), p.end.toJSDate()), this.today(tenantId), this.toProcess(tenantId)]);

    return {
      range,
      period: { from: p.start.toISO(), to: p.end.toISO(), unit },
      kpis: {
        revenueCents: revenue,
        revenueChangePct: pct(revenue, prevRevenue),
        shopRevenueCents: shopRevenue,
        orders: orders.length,
        ordersChangePct: pct(orders.length, prevOrders._count._all),
        averageBasketCents: orders.length ? Math.round(revenue / orders.length) : 0,
        appointments: appointments.length,
        appointmentsChangePct: pct(appointments.length, prevAppointments),
        appointmentRevenueCents: appointmentRevenue,
        newCustomers,
        newCustomersChangePct: pct(newCustomers, prevCustomers),
        newSubscribers,
      },
      series: [...series.values()],
      topProducts,
      today,
      toProcess,
    };
  }

  /** Cartes « à faire maintenant » */
  async toProcess(tenantId: string) {
    const [toShip, returns, pendingAppointments, toClose, reviews, messages, lowStock, resellerRequests] = await Promise.all([
      this.prisma.order.count({ where: { tenantId, status: { in: ['PAID', 'PREPARING'] } } }),
      this.prisma.order.count({ where: { tenantId, status: { in: ['DELIVERED', 'SHIPPED'] }, events: { some: { type: 'RETURN_REQUESTED' } } } }),
      this.prisma.appointment.count({ where: { tenantId, status: 'PENDING' } }),
      // Rendez-vous passés jamais clôturés : leur encaissement au salon manque au chiffre d'affaires
      this.prisma.appointment.count({ where: { tenantId, status: { in: ['PENDING', 'CONFIRMED'] }, endAt: { lt: new Date() } } }),
      this.prisma.review.count({ where: { tenantId, status: 'PENDING' } }),
      this.prisma.contactMessage.count({ where: { tenantId, status: 'NEW' } }),
      this.lowStock(tenantId, 8),
      this.prisma.resellerProfile.count({ where: { tenantId, status: 'PENDING' } }),
    ]);
    return { ordersToShip: toShip, returnRequests: returns, appointmentsToApprove: pendingAppointments, appointmentsToClose: toClose, reviewsToModerate: reviews, unreadMessages: messages, lowStock, resellerRequests };
  }

  private async lowStock(tenantId: string, limit: number) {
    const rows = await this.prisma.$queryRaw<{ id: string; sku: string; stock: number; threshold: number; name: unknown; variant: unknown; productId: string; slug: string }[]>`
      SELECT v."id", v."sku", v."stock", v."lowStockThreshold" AS threshold, p."name", v."name" AS variant, p."id" AS "productId", p."slug"
      FROM "ProductVariant" v
      JOIN "Product" p ON p."id" = v."productId"
      WHERE v."tenantId" = ${tenantId} AND v."isActive" = true AND p."status" = 'PUBLISHED' AND v."stock" <= v."lowStockThreshold"
      ORDER BY v."stock" ASC
      LIMIT ${limit}`;
    return rows.map((r) => ({ variantId: r.id, productId: r.productId, slug: r.slug, sku: r.sku, stock: r.stock, threshold: r.threshold, name: r.name, variantName: r.variant, outOfStock: r.stock <= 0 }));
  }

  private async topProducts(tenantId: string, from: Date, to: Date) {
    const rows = await this.prisma.orderItem.groupBy({
      by: ['productId'],
      where: { productId: { not: null }, order: { tenantId, status: { in: [...PAID] }, paidAt: { gte: from, lte: to } } },
      _sum: { quantity: true, totalCents: true },
      orderBy: { _sum: { totalCents: 'desc' } },
      take: 5,
    });
    const products = await this.prisma.product.findMany({ where: { id: { in: rows.map((r) => r.productId!) } }, select: { id: true, name: true, slug: true } });
    const byId = new Map(products.map((p) => [p.id, p]));
    return rows.map((r) => ({ productId: r.productId, name: byId.get(r.productId!)?.name ?? { fr: 'Produit supprimé' }, slug: byId.get(r.productId!)?.slug ?? null, quantity: r._sum.quantity ?? 0, revenueCents: r._sum.totalCents ?? 0 }));
  }

  private async today(tenantId: string) {
    const tenant = await this.tenants.getById(tenantId);
    const start = DateTime.now().setZone(tenant.timezone).startOf('day');
    const [summary, ordersToday, apptToday] = await Promise.all([
      this.booking.todaySummary(tenantId),
      this.prisma.order.aggregate({ where: { tenantId, status: { in: [...PAID] }, paidAt: { gte: start.toJSDate() } }, _sum: { totalCents: true, refundedCents: true }, _count: { _all: true } }),
      this.appointmentCents(tenantId, start.toJSDate(), new Date()),
    ]);
    const shop = (ordersToday._sum.totalCents ?? 0) - (ordersToday._sum.refundedCents ?? 0);
    return { appointments: summary.today, nextAppointments: summary.next, ordersCount: ordersToday._count._all, revenueCents: shop + apptToday, shopRevenueCents: shop, appointmentRevenueCents: apptToday };
  }

  /**
   * Encaissements des rendez-vous sur une période, datés au jour où l'argent est reçu :
   * paiement en ligne (net des remboursements) le jour du paiement, encaissement au salon le jour de la prestation.
   */
  private async appointmentPayments(tenantId: string, from: Date, to: Date) {
    const [online, onSite] = await Promise.all([
      this.prisma.appointment.findMany({
        where: { tenantId, depositPaidCents: { gt: 0 }, depositPaidAt: { gte: from, lte: to } },
        select: { depositPaidAt: true, depositPaidCents: true, depositRefundedCents: true },
        take: 50_000,
      }),
      this.prisma.appointment.findMany({
        where: { tenantId, status: 'COMPLETED', onSitePaidCents: { gt: 0 }, completedAt: { gte: from, lte: to } },
        select: { completedAt: true, onSitePaidCents: true },
        take: 50_000,
      }),
    ]);
    return [
      ...online.map((a) => ({ at: a.depositPaidAt!, cents: Math.max(0, a.depositPaidCents - a.depositRefundedCents) })),
      ...onSite.map((a) => ({ at: a.completedAt!, cents: a.onSitePaidCents })),
    ];
  }

  private async appointmentCents(tenantId: string, from: Date, to: Date) {
    const [online, onSite] = await Promise.all([
      this.prisma.appointment.aggregate({ where: { tenantId, depositPaidCents: { gt: 0 }, depositPaidAt: { gte: from, lte: to } }, _sum: { depositPaidCents: true, depositRefundedCents: true } }),
      this.prisma.appointment.aggregate({ where: { tenantId, status: 'COMPLETED', completedAt: { gte: from, lte: to } }, _sum: { onSitePaidCents: true } }),
    ]);
    return (online._sum.depositPaidCents ?? 0) - (online._sum.depositRefundedCents ?? 0) + (onSite._sum.onSitePaidCents ?? 0);
  }

  /** Fil d'activité : dernières commandes et derniers rendez-vous */
  async activity(tenantId: string) {
    const [orders, appointments] = await Promise.all([
      this.prisma.order.findMany({ where: { tenantId, status: { not: 'PENDING_PAYMENT' } }, orderBy: { createdAt: 'desc' }, take: 8, select: { id: true, number: true, status: true, totalCents: true, createdAt: true, email: true } }),
      this.prisma.appointment.findMany({ where: { tenantId, status: { not: 'PENDING_PAYMENT' } }, orderBy: { createdAt: 'desc' }, take: 8, include: { service: { select: { name: true } } } }),
    ]);
    const feed = [
      ...orders.map((o) => ({ type: 'order' as const, id: o.id, title: o.number, subtitle: o.email, status: o.status, amountCents: o.totalCents, at: o.createdAt })),
      ...appointments.map((a) => ({ type: 'appointment' as const, id: a.id, title: `${a.number} · ${t(a.service.name)}`, subtitle: a.customerName, status: a.status, amountCents: a.priceCents, at: a.createdAt })),
    ];
    return feed.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 12);
  }
}
