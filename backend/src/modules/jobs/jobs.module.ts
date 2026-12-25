import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger, Module, OnModuleInit } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import type { Job, Queue } from 'bullmq';
import { t } from '../../common/utils';
import { PrismaService } from '../../prisma/prisma.service';
import { QUEUE_MAINTENANCE } from '../../queues';
import { BookingModule } from '../booking/booking.module';
import { BookingService } from '../booking/booking.service';
import { AbandonedCartsService } from '../cart/abandoned.service';
import { CartModule } from '../cart/cart.module';
import { CampaignsModule } from '../campaigns/campaigns.module';
import { CampaignsService } from '../campaigns/campaigns.service';
import { NotificationsService } from '../notifications/notifications.service';
import { OrdersModule } from '../orders/orders.module';
import { OrdersService } from '../orders/orders.service';
import { TenantsService } from '../tenants/tenants.service';
import { REVIEW_MARK, REVIEW_REPEAT_DAYS, reviewRequestPlan, reviewWindow } from './review-requests';
import { DEFAULT_TIMEZONE, LEGACY_SCHEDULERS, MINUTE, dueJobs, inQuietHours, parseQuietHours, tickMinutes } from './schedule';

@Injectable()
@Processor(QUEUE_MAINTENANCE, { concurrency: 1 })
export class MaintenanceProcessor extends WorkerHost implements OnModuleInit {
  private readonly logger = new Logger('Jobs');
  /** Dernière exécution réussie de chaque tâche (en mémoire : au redémarrage, tout est dû une fois) */
  private readonly lastRun = new Map<string, number>();

  constructor(
    @InjectQueue(QUEUE_MAINTENANCE) private readonly queue: Queue,
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
    private readonly booking: BookingService,
    private readonly notifications: NotificationsService,
    private readonly tenants: TenantsService,
    private readonly campaigns: CampaignsService,
    private readonly abandoned: AbandonedCartsService,
  ) {
    super();
  }

  onModuleInit() {
    // Sans await : si Redis est injoignable, l'API démarre quand même (les tâches reprennent dès que Redis répond)
    void this.registerSchedules().catch((e: unknown) => this.logger.error(`Planification des tâches impossible (Redis ?) : ${e instanceof Error ? e.message : String(e)}`));
  }

  private async registerSchedules() {
    // Un seul passage régulier (planificateur BullMQ sur Redis : une exécution même avec plusieurs instances)
    for (const name of LEGACY_SCHEDULERS) await this.queue.removeJobScheduler(name).catch(() => false);
    const every = tickMinutes(process.env.JOBS_TICK_MINUTES) * MINUTE;
    await this.queue.upsertJobScheduler('maintenance-tick', { every }, { name: 'maintenance-tick', opts: { removeOnComplete: 5, removeOnFail: 20 } });
    // Nettoyage quotidien : un seul réveil de la base par jour, autorisé même la nuit
    await this.queue.upsertJobScheduler('cleanup', { every: 24 * 60 * MINUTE }, { name: 'cleanup', opts: { removeOnComplete: 5, removeOnFail: 20 } });
    this.logger.log(`Tâches planifiées : un passage toutes les ${every / MINUTE} min, en pause de ${process.env.JOBS_QUIET_HOURS ?? '22-7'} h (${process.env.JOBS_TZ ?? DEFAULT_TIMEZONE})`);
  }

  async process(job: Job): Promise<unknown> {
    if (job.name === 'maintenance-tick') return this.tick();
    return this.run(job.name);
  }

  /**
   * Passage régulier : lance les tâches dues, l'une après l'autre (une panne de l'une n'arrête pas les autres).
   * La nuit, il ne fait RIEN et n'ouvre aucune connexion : la base Neon peut se mettre en veille.
   * Au retour du jour, le premier passage rattrape tout (commandes à expirer, rappels en retard…).
   */
  private async tick() {
    const tz = process.env.JOBS_TZ || DEFAULT_TIMEZONE;
    if (inQuietHours(new Date(), tz, parseQuietHours(process.env.JOBS_QUIET_HOURS))) return 'quiet';
    const now = Date.now();
    const done: string[] = [];
    for (const name of dueJobs(now, this.lastRun, tickMinutes(process.env.JOBS_TICK_MINUTES))) {
      try {
        await this.run(name);
        this.lastRun.set(name, now);
        done.push(name);
      } catch (e) {
        this.logger.warn(`Tâche « ${name} » en échec (réessayée au prochain passage) : ${e instanceof Error ? e.message.split('\n').pop() : String(e)}`);
      }
    }
    return done;
  }

  private async run(name: string): Promise<unknown> {
    switch (name) {
      case 'expire-orders': {
        const n = await this.orders.expirePending();
        if (n) this.logger.log(`${n} commande(s) non payée(s) expirée(s), stock libéré`);
        return n;
      }
      case 'expire-appointment-holds': {
        const n = await this.booking.expireHolds();
        if (n) this.logger.log(`${n} créneau(x) libéré(s) (acompte non réglé)`);
        return n;
      }
      case 'appointment-reminders':
        return this.booking.sendReminders();
      case 'abandoned-carts':
        return this.abandonedCarts();
      case 'campaigns':
        return this.campaigns.dispatch();
      case 'review-requests':
        return this.reviewRequests();
      case 'appointment-review-requests':
        return this.appointmentReviewRequests();
      case 'cleanup':
        return this.cleanup();
      default:
        return null;
    }
  }

  /** Relance unique des paniers abandonnés (réglable ou désactivable dans les paramètres de commande) */
  private async abandonedCarts() {
    const tenants = await this.prisma.tenant.findMany({ where: { status: 'ACTIVE' } });
    let sent = 0;
    for (const tenant of tenants) {
      const settings = await this.tenants.getSettings(tenant.id);
      const cfg = settings.checkout as Record<string, any>;
      if (cfg.abandonedCartEnabled === false || !this.tenants.isModuleEnabled(tenant, 'shop')) continue;
      const hours = Number(cfg.abandonedCartHours) > 0 ? Number(cfg.abandonedCartHours) : 3;
      const carts = await this.prisma.cart.findMany({
        where: {
          tenantId: tenant.id,
          abandonedNotifiedAt: null,
          items: { some: {} },
          updatedAt: { lt: new Date(Date.now() - hours * 3_600_000), gt: new Date(Date.now() - 7 * 86_400_000) },
          OR: [{ userId: { not: null } }, { email: { not: null } }],
        },
        include: { user: true },
        take: 100,
      });
      const promoCode = ((cfg.abandonedCartPromoCode as string | undefined) || null) as string | null;
      for (const cart of carts) {
        const email = cart.user?.email ?? cart.email;
        if (!email || email.endsWith('@deleted.invalid')) continue;
        // Une commande récente par la même personne rend la relance inutile
        const recent = await this.prisma.order.count({ where: { tenantId: tenant.id, email, createdAt: { gt: cart.updatedAt } } });
        const claimed = await this.prisma.cart.updateMany({ where: { id: cart.id, abandonedNotifiedAt: null }, data: { abandonedNotifiedAt: new Date() } });
        if (!claimed.count || recent) continue;
        if (await this.abandoned.remind(tenant, cart, promoCode)) sent++;
      }
    }
    if (sent) this.logger.log(`${sent} relance(s) de panier envoyée(s)`);
    return sent;
  }

  /**
   * Demande d'avis unique, quelques jours après la livraison (7 par défaut, réglable ou désactivable) :
   * uniquement pour les clientes avec un compte, et seulement pour les produits qu'elles n'ont pas encore notés.
   */
  private async reviewRequests() {
    const tenants = await this.prisma.tenant.findMany({ where: { status: 'ACTIVE' } });
    let sent = 0;
    for (const tenant of tenants) {
      if (!this.tenants.isModuleEnabled(tenant, 'shop')) continue;
      const cfg = (await this.tenants.getSettings(tenant.id)).checkout as Record<string, any>;
      if (cfg.reviewRequestEnabled === false) continue;
      const days = Number(cfg.reviewRequestDays) > 0 ? Number(cfg.reviewRequestDays) : 7;
      const day = 86_400_000;
      const orders = await this.prisma.order.findMany({
        where: { tenantId: tenant.id, status: 'DELIVERED', userId: { not: null }, deliveredAt: { lt: new Date(Date.now() - days * day), gt: new Date(Date.now() - (days + 3) * day) } },
        include: { items: true },
        take: 100,
      });
      for (const order of orders) {
        if (!order.userId || !order.deliveredAt || order.email.endsWith('@deleted.invalid')) continue;
        const already = await this.prisma.emailLog.count({ where: { tenantId: tenant.id, to: order.email, templateKey: 'review.request', createdAt: { gt: order.deliveredAt } } });
        if (already) continue;
        const productIds = [...new Set(order.items.map((i) => i.productId).filter((x): x is string => !!x))];
        const reviewed = new Set((await this.prisma.review.findMany({ where: { userId: order.userId, productId: { in: productIds } }, select: { productId: true } })).map((r) => r.productId));
        const todo = order.items.filter((i) => i.productId && !reviewed.has(i.productId)).slice(0, 3);
        if (!todo.length) continue;
        const shipping = order.shippingAddress as Record<string, string>;
        await this.notifications.notify(
          tenant.id,
          'review.request',
          { userId: order.userId, email: order.email, locale: order.locale, name: shipping.firstName },
          {
            customer: { firstName: shipping.firstName },
            order: { number: order.number },
            orderUrl: await this.tenants.webUrl(tenant.id, this.orders.orderUrlPath(order)),
            products: todo.map((i) => ({ name: i.name })),
          },
          { category: 'marketing', url: this.orders.orderUrlPath(order) },
        );
        sent++;
      }
    }
    if (sent) this.logger.log(`${sent} demande(s) d'avis envoyée(s)`);
    return sent;
  }

  /**
   * Demande d'avis Google, quelques heures après la fin d'un rendez-vous (3 h par défaut, réglable ou désactivable
   * dans Réglages → Référencement). Une seule fois par rendez-vous, et au plus une fois par période pour une même
   * cliente. Concerne les rendez-vous « réalisés » ou confirmés et passés ; ceux annulés ou marqués absents sont ignorés.
   */
  private async appointmentReviewRequests() {
    const tenants = await this.prisma.tenant.findMany({ where: { status: 'ACTIVE' } });
    let sent = 0;
    for (const tenant of tenants) {
      if (!this.tenants.isModuleEnabled(tenant, 'booking')) continue;
      const settings = await this.tenants.getSettings(tenant.id);
      const plan = reviewRequestPlan(settings.seo);
      if (!plan) continue;
      const { from, to } = reviewWindow(Date.now(), plan.delayHours);
      const appointments = await this.prisma.appointment.findMany({
        where: { tenantId: tenant.id, status: { in: ['COMPLETED', 'CONFIRMED'] }, endAt: { gte: from, lt: to }, NOT: { remindersSent: { has: REVIEW_MARK } } },
        include: { service: true },
        orderBy: { endAt: 'asc' },
        take: 100,
      });
      for (const a of appointments) {
        // Marquer d'abord : même si l'envoi échoue ou si deux serveurs tournent, la cliente ne reçoit jamais deux demandes
        const claimed = await this.prisma.appointment.updateMany({ where: { id: a.id, NOT: { remindersSent: { has: REVIEW_MARK } } }, data: { remindersSent: { push: REVIEW_MARK } } });
        if (!claimed.count || !a.customerEmail || a.customerEmail.endsWith('@deleted.invalid')) continue;
        const recent = await this.prisma.emailLog.count({ where: { tenantId: tenant.id, to: a.customerEmail, templateKey: 'appointment.review', createdAt: { gt: new Date(Date.now() - REVIEW_REPEAT_DAYS * 86_400_000) } } });
        if (recent) continue;
        const path = `/compte/rendez-vous/${a.id}`;
        await this.notifications.notify(
          tenant.id,
          'appointment.review',
          { userId: a.userId, email: a.customerEmail, locale: a.locale, name: a.customerName.split(' ')[0] },
          { customer: { firstName: a.customerName.split(' ')[0] }, appointment: { serviceName: t(a.service.name, a.locale) }, reviewUrl: plan.url },
          { category: 'marketing', url: path },
        );
        sent++;
      }
    }
    if (sent) this.logger.log(`${sent} demande(s) d'avis Google envoyée(s) après rendez-vous`);
    return sent;
  }

  /** Purge quotidienne des données techniques périmées */
  private async cleanup() {
    const now = new Date();
    const ago = (days: number) => new Date(Date.now() - days * 86_400_000);
    const [sessions, tokens, notifs, logs, guestCarts] = await Promise.all([
      this.prisma.session.deleteMany({ where: { OR: [{ expiresAt: { lt: now } }, { revokedAt: { lt: ago(30) } }] } }),
      this.prisma.authToken.deleteMany({ where: { expiresAt: { lt: ago(1) } } }),
      this.prisma.notification.deleteMany({ where: { createdAt: { lt: ago(180) } } }),
      this.prisma.emailLog.deleteMany({ where: { createdAt: { lt: ago(180) } } }),
      this.prisma.cart.deleteMany({ where: { userId: null, updatedAt: { lt: ago(60) } } }),
    ]);
    this.logger.log(`Nettoyage : ${sessions.count} sessions, ${tokens.count} jetons, ${notifs.count} notifications, ${logs.count} journaux, ${guestCarts.count} paniers invités`);
    return null;
  }
}

@Module({
  imports: [BullModule.registerQueue({ name: QUEUE_MAINTENANCE }), OrdersModule, BookingModule, CampaignsModule, CartModule],
  providers: [MaintenanceProcessor],
})
export class JobsModule {}
