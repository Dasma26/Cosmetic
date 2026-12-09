import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, Tenant } from '@prisma/client';
import { DateTime } from 'luxon';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser } from '../../common/types';
import { nextNumber, paged, paginate, t } from '../../common/utils';
import { eur, frDate, type ExportSpec } from '../../common/utils/export-file';
import { NotificationsService } from '../notifications/notifications.service';
import { StripeService } from '../payments/stripe.service';
import { TenantsService } from '../tenants/tenants.service';
import { AvailabilityService } from './availability.service';
import type { AdminCancelAppointmentDto, AdminCreateAppointmentDto, AdminMoveDto, AgendaQuery, AppointmentHistoryQuery, CreateAppointmentDto } from './booking.dto';
import { buildIcs, googleCalendarUrl, icsToken } from './ics.util';
import { paymentModeOf, ServicesService } from './services.service';

const INCLUDE = { service: true } satisfies Prisma.AppointmentInclude;
type AppointmentFull = Prisma.AppointmentGetPayload<{ include: typeof INCLUDE }>;
const HISTORY_VIEWS = ['all', 'upcoming', 'to-close', 'done', 'cancelled'] as const;
type HistoryView = (typeof HISTORY_VIEWS)[number];
const STATUS_FR: Record<string, string> = { PENDING_PAYMENT: 'Paiement en attente', PENDING: 'A valider', CONFIRMED: 'Confirme', COMPLETED: 'Realise', CANCELLED: 'Annule', NO_SHOW: 'Absence' };
const METHOD_FR: Record<string, string> = { CASH: 'Especes', CARD: 'Carte', TRANSFER: 'Virement', OTHER: 'Autre' };

const OPEN_STATUSES = ['PENDING_PAYMENT', 'PENDING', 'CONFIRMED'];

@Injectable()
export class BookingService {
  private readonly logger = new Logger(BookingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly tenants: TenantsService,
    private readonly services: ServicesService,
    private readonly availability: AvailabilityService,
    private readonly stripe: StripeService,
    private readonly notifications: NotificationsService,
  ) {}

  // ═══════════════════════════ Réservation (cliente) ══════════════════════════

  /**
   * Parcours : prestation → options → créneau → photo d'inspiration / notes → compte → acompte → confirmation.
   * Le créneau est revérifié et réservé dans une transaction verrouillée : aucun double rendez-vous possible.
   * Avec acompte, le créneau reste bloqué pendant le délai de paiement puis est libéré automatiquement.
   */
  async create(tenant: Tenant, user: AuthUser | undefined, dto: CreateAppointmentDto) {
    const settings = await this.tenants.getSettings(tenant.id);
    if (!this.tenants.isModuleEnabled(tenant, 'booking')) throw new ForbiddenException('La prise de rendez-vous est désactivée');
    if (settings.vacation.enabled) throw new ForbiddenException(settings.vacation.message ? t(settings.vacation.message, 'fr') : 'Les rendez-vous sont suspendus pour le moment');
    if (!dto.acceptTerms) throw new BadRequestException('Vous devez accepter les conditions de rendez-vous');
    if (!user) throw new UnauthorizedException('Connectez-vous ou créez un compte pour réserver');

    const profile = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    const phone = dto.phone?.trim() || profile.phone;
    if (!phone) throw new BadRequestException('Un numéro de téléphone est nécessaire pour confirmer votre rendez-vous');
    if (dto.phone && !profile.phone) await this.prisma.user.update({ where: { id: profile.id }, data: { phone } });

    const quote = await this.services.quote(tenant.id, dto.serviceId, dto.optionIds);
    const startAt = new Date(dto.startAt);
    if (Number.isNaN(startAt.getTime())) throw new BadRequestException('Créneau invalide');
    const dims = { durationMinutes: quote.durationMinutes, bufferMinutes: quote.bufferMinutes };
    const endAt = new Date(startAt.getTime() + dims.durationMinutes * 60_000);
    const blockedUntil = new Date(endAt.getTime() + dims.bufferMinutes * 60_000);
    const locale = dto.locale && tenant.locales.includes(dto.locale) ? dto.locale : profile.locale;
    // Paiement choisi par la cliente : rien en ligne (sur place), acompte du montant de son choix, ou totalité
    const dueCents = this.amountDueNow(quote, dto, tenant.currency);
    const needsDeposit = dueCents > 0;
    if (needsDeposit && !this.stripe.enabled && !this.stripe.simulationAllowedFor(user.role)) {
      throw new ServiceUnavailableException('Le paiement en ligne n’est pas encore activé sur ce site. Merci de réessayer plus tard.');
    }
    const holdMinutes = settings.booking.holdMinutes;

    const appointment = await this.prisma.$transaction(async (tx) => {
      await this.availability.lock(tx, tenant.id);
      if (!(await this.availability.assertSlotFree(tx, tenant, startAt, dims))) {
        throw new ConflictException('Ce créneau vient d’être réservé. Merci d’en choisir un autre.');
      }
      const number = await nextNumber(tx, tenant.id, 'appointment', 'RDV');
      return tx.appointment.create({
        data: {
          tenantId: tenant.id,
          number,
          serviceId: quote.service.id,
          userId: user.id,
          customerName: `${profile.firstName ?? ''} ${profile.lastName ?? ''}`.trim() || profile.email,
          customerEmail: profile.email,
          customerPhone: phone,
          locale,
          startAt,
          endAt,
          blockedUntil,
          status: needsDeposit ? 'PENDING_PAYMENT' : settings.booking.autoConfirm ? 'CONFIRMED' : 'PENDING',
          options: quote.optionsSnapshot as unknown as Prisma.InputJsonValue,
          priceCents: quote.priceCents,
          depositCents: dueCents,
          holdExpiresAt: needsDeposit ? new Date(Date.now() + holdMinutes * 60_000) : null,
          customerNotes: dto.customerNotes,
          inspirationUrls: dto.inspirationUrls ?? [],
          source: 'ONLINE',
        },
        include: INCLUDE,
      });
    });

    if (!needsDeposit) {
      // Réservation gratuite : aucun paiement, confirmée tout de suite ou à valider selon le réglage « confirmation automatique »
      await this.afterBooked(appointment.id);
      return { appointment: await this.presentOne(appointment.id), payment: { required: false } };
    }

    if (!this.stripe.enabled) {
      return { appointment: await this.presentOne(appointment.id), payment: { required: true, simulated: true, expiresAt: appointment.holdExpiresAt } };
    }
    try {
      const intent = await this.stripe.createPaymentIntent(
        {
          amountCents: dueCents,
          currency: tenant.currency,
          description: `${tenant.name} — ${dueCents >= quote.priceCents ? 'paiement' : 'acompte'} ${appointment.number}`,
          metadata: { type: 'appointment', appointmentId: appointment.id, tenantId: tenant.id, number: appointment.number },
          idempotencyKey: `appointment_${appointment.id}`,
        },
        tenant.stripeAccountId,
      );
      await this.prisma.appointment.update({ where: { id: appointment.id }, data: { stripePaymentIntentId: intent.id } });
      return {
        appointment: await this.presentOne(appointment.id),
        payment: { required: true, clientSecret: intent.client_secret, publishableKey: this.stripe.publishableKey, stripeAccount: tenant.stripeAccountId, expiresAt: appointment.holdExpiresAt },
      };
    } catch (e) {
      await this.prisma.appointment.update({ where: { id: appointment.id }, data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: 'Erreur de paiement', holdExpiresAt: null } });
      throw e;
    }
  }

  /**
   * Montant à régler en ligne à la réservation, selon le choix de la cliente (vérifié côté serveur) :
   * - ON_SITE : 0 €, seulement si la boutique autorise la réservation sans paiement ;
   * - DEPOSIT : le montant saisi (par défaut l'acompte proposé), entre l'acompte minimum et le prix ;
   * - FULL    : la totalité.
   */
  private amountDueNow(
    quote: { priceCents: number; depositCents: number; minDepositCents: number; payOnSite: boolean },
    dto: Pick<CreateAppointmentDto, 'paymentChoice' | 'depositAmountCents' | 'payInFull'>,
    currency: string,
  ) {
    if (quote.priceCents <= 0) return 0;
    const money = (c: number) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: currency || 'EUR' }).format(c / 100);
    // Ancienne application : pas de choix explicite → totalité si demandée, sinon sur place quand c'est permis, sinon l'acompte proposé
    const choice = dto.paymentChoice ?? (dto.payInFull ? 'FULL' : quote.payOnSite ? 'ON_SITE' : 'DEPOSIT');
    if (choice === 'FULL') return quote.priceCents;
    if (choice === 'ON_SITE') {
      if (!quote.payOnSite) throw new BadRequestException('Un acompte est demandé pour réserver : choisissez « Verser un acompte » ou « Payer la totalité ».');
      return 0;
    }
    const amount = dto.depositAmountCents ?? quote.depositCents;
    if (amount < quote.minDepositCents) throw new BadRequestException(`L’acompte minimum est de ${money(quote.minDepositCents)}.`);
    return Math.min(amount, quote.priceCents);
  }

  /** Paiement simulé (sans Stripe) : développement, ou démonstration par l'équipe en production — jamais pour une cliente */
  async simulateDeposit(tenantId: string, id: string, user: AuthUser) {
    if (!this.stripe.simulationAllowedFor(user.role)) throw new ForbiddenException('Le paiement test est désactivé : le paiement en ligne doit passer par Stripe.');
    const a = await this.prisma.appointment.findFirst({ where: { id, tenantId, userId: user.id, status: 'PENDING_PAYMENT' } });
    if (!a) throw new NotFoundException('Rendez-vous introuvable');
    await this.markDepositPaid(a.id, `sim_${a.id}`);
    return { paid: true };
  }

  /** Webhook Stripe : acompte (ou totalité) réglé — idempotent, même avec deux livraisons simultanées */
  async markDepositPaid(appointmentId: string, paymentIntentId?: string, received?: { amountCents: number; currency: string }) {
    const a = await this.prisma.appointment.findUnique({ where: { id: appointmentId }, include: INCLUDE });
    if (!a) return;
    const tenant = await this.tenants.getById(a.tenantId);
    const settings = await this.tenants.getSettings(a.tenantId);
    const nextStatus = settings.booking.autoConfirm ? 'CONFIRMED' : 'PENDING';

    if (received && (received.amountCents < a.depositCents || received.currency.toUpperCase() !== tenant.currency.toUpperCase())) {
      this.logger.error(`Montant encaissé incohérent pour ${a.number} : ${received.amountCents} ${received.currency} au lieu de ${a.depositCents}`);
      await this.alertAdmins(a, 'Montant encaissé incohérent', `Le rendez-vous ${a.number} a reçu ${received.amountCents / 100} ${received.currency.toUpperCase()} au lieu de l'acompte attendu : vérifiez le paiement dans Stripe.`, received.amountCents);
      return;
    }

    if (a.status === 'PENDING_PAYMENT') {
      const claim = await this.prisma.appointment.updateMany({
        where: { id: a.id, status: 'PENDING_PAYMENT' },
        data: { status: nextStatus, depositPaidCents: a.depositCents, depositPaidAt: new Date(), holdExpiresAt: null, stripePaymentIntentId: paymentIntentId ?? a.stripePaymentIntentId },
      });
      if (claim.count) await this.afterBooked(a.id);
      return;
    }
    if (a.status === 'CANCELLED' && a.depositPaidCents === 0) {
      // Paiement arrivé après la libération du créneau : on le reprend s'il est toujours libre, sinon remboursement
      const dims = { durationMinutes: Math.round((a.endAt.getTime() - a.startAt.getTime()) / 60_000), bufferMinutes: Math.round((a.blockedUntil.getTime() - a.endAt.getTime()) / 60_000) };
      const reinstated = await this.prisma.$transaction(async (tx) => {
        await this.availability.lock(tx, a.tenantId);
        if (!(await this.availability.assertSlotFree(tx, tenant, a.startAt, dims, a.id))) return false;
        await tx.appointment.update({
          where: { id: a.id },
          data: { status: nextStatus, cancelledAt: null, cancelReason: null, depositPaidCents: a.depositCents, depositPaidAt: new Date(), holdExpiresAt: null, stripePaymentIntentId: paymentIntentId ?? a.stripePaymentIntentId },
        });
        return true;
      });
      if (reinstated) return this.afterBooked(a.id);
      await this.prisma.appointment.update({ where: { id: a.id }, data: { depositPaidCents: a.depositCents, depositPaidAt: new Date(), stripePaymentIntentId: paymentIntentId ?? a.stripePaymentIntentId } });
      const refunded = await this.refundDeposit(a.id);
      await this.notifyCustomer(a, 'appointment.cancelled', { refundCents: refunded });
    }
  }

  private async afterBooked(appointmentId: string) {
    const a = await this.prisma.appointment.findUniqueOrThrow({ where: { id: appointmentId }, include: INCLUDE });
    await this.notifyCustomer(a, a.status === 'CONFIRMED' ? 'appointment.confirmed' : 'appointment.requested');
    await this.notifications.notifyAdmins(a.tenantId, 'admin.appointment.new', { appointment: this.templateAppointment(a), needsApproval: a.status === 'PENDING' }, { url: `/admin/agenda?open=${a.id}` });
  }

  // ═══════════════════════════ Annulation, report ═════════════════════════════

  async cancelByCustomer(tenantId: string, userId: string, id: string, reason?: string) {
    const a = await this.prisma.appointment.findFirst({ where: { id, tenantId, userId }, include: INCLUDE });
    if (!a) throw new NotFoundException('Rendez-vous introuvable');
    if (!OPEN_STATUSES.includes(a.status)) throw new BadRequestException('Ce rendez-vous ne peut plus être annulé');
    const settings = await this.tenants.getSettings(tenantId);
    const free = this.isFreeCancel(a, settings.booking.cancelNoticeHours);
    // Politique configurable : annulation à temps → acompte remboursé (ou conservé selon le réglage) ; hors délai → acompte conservé
    const refund = free && settings.booking.depositRefundableOnCancel;
    // Conformément aux CGV, seul l'ACOMPTE reste acquis : si la cliente a payé plus (ex. la totalité), l'excédent lui est rendu
    const partial = refund ? 0 : await this.refundableAboveDeposit(a);
    await this.cancelInternal(a, { by: 'CUSTOMER', reason, refund, refundCents: partial, notify: true });
    return {
      cancelled: true,
      depositRefunded: (refund && a.depositPaidCents > 0) || partial > 0,
      partialRefundCents: partial,
      freeCancellation: free,
      presented: await this.presentOne(a.id),
    };
  }

  /** Montant payé en ligne au-delà de l'acompte de la prestation (rendu lors d'une annulation où l'acompte est conservé) */
  private async refundableAboveDeposit(a: AppointmentFull): Promise<number> {
    const kept = a.depositPaidCents - a.depositRefundedCents;
    if (kept <= 0 || a.priceCents <= 0) return 0;
    const policy = await this.services.policy(a.tenantId);
    const retained = this.services.suggestedDeposit(a.service, a.priceCents, policy);
    return Math.max(0, kept - retained);
  }

  async rescheduleByCustomer(tenant: Tenant, userId: string, id: string, startAtIso: string) {
    const a = await this.prisma.appointment.findFirst({ where: { id, tenantId: tenant.id, userId }, include: INCLUDE });
    if (!a) throw new NotFoundException('Rendez-vous introuvable');
    if (!['PENDING', 'CONFIRMED'].includes(a.status)) throw new BadRequestException('Ce rendez-vous ne peut plus être déplacé');
    const settings = await this.tenants.getSettings(tenant.id);
    if (!this.isFreeCancel(a, settings.booking.cancelNoticeHours)) {
      throw new BadRequestException(`Le report n’est possible que jusqu’à ${settings.booking.cancelNoticeHours} h avant le rendez-vous. Contactez-nous.`);
    }
    await this.move(tenant, a, new Date(startAtIso), { strict: true });
    const fresh = await this.prisma.appointment.findUniqueOrThrow({ where: { id }, include: INCLUDE });
    await this.notifyCustomer(fresh, 'appointment.rescheduled');
    await this.notifications.notifyAdmins(tenant.id, 'admin.appointment.moved', { appointment: this.templateAppointment(fresh) }, { url: `/admin/agenda?open=${id}` });
    return this.presentOne(id);
  }

  private async move(tenant: Tenant, a: AppointmentFull, startAt: Date, opts: { strict: boolean }) {
    if (Number.isNaN(startAt.getTime())) throw new BadRequestException('Créneau invalide');
    const durMin = Math.round((a.endAt.getTime() - a.startAt.getTime()) / 60_000);
    const bufMin = Math.round((a.blockedUntil.getTime() - a.endAt.getTime()) / 60_000);
    const dims = { durationMinutes: durMin, bufferMinutes: bufMin };
    await this.prisma.$transaction(async (tx) => {
      await this.availability.lock(tx, tenant.id);
      const free = opts.strict ? await this.availability.assertSlotFree(tx, tenant, startAt, dims, a.id) : await this.availability.isFreeForAdmin(tx, tenant, startAt, dims, a.id);
      if (!free) throw new ConflictException('Ce créneau n’est pas disponible');
      const endAt = new Date(startAt.getTime() + durMin * 60_000);
      await tx.appointment.update({
        where: { id: a.id },
        data: { startAt, endAt, blockedUntil: new Date(endAt.getTime() + bufMin * 60_000), remindersSent: [] },
      });
    });
    // Le créneau libéré peut intéresser la liste d'attente
    await this.notifyWaitlist(a.tenantId, a.serviceId, a.startAt);
  }

  /** Annulation commune : libère le créneau, rembourse l'acompte si demandé, prévient la cliente, relance la liste d'attente */
  private async cancelInternal(a: AppointmentFull, opts: { by: 'CUSTOMER' | 'ADMIN' | 'SYSTEM'; reason?: string; refund: boolean; refundCents?: number; notify: boolean; declined?: boolean }) {
    // Verrou : deux annulations simultanées (double clic, deux onglets) ne remboursent pas deux fois
    const claim = await this.prisma.appointment.updateMany({
      where: { id: a.id, status: a.status },
      data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: opts.reason ?? null, holdExpiresAt: null },
    });
    if (!claim.count) throw new ConflictException('Ce rendez-vous vient d’être modifié. Actualisez la page.');
    if (a.status === 'PENDING_PAYMENT' && a.stripePaymentIntentId) {
      const tenant = await this.tenants.getById(a.tenantId);
      await this.stripe.cancelPaymentIntent(a.stripePaymentIntentId, tenant.stripeAccountId);
    }
    let refunded = 0;
    const partial = !opts.refund && opts.refundCents && opts.refundCents > 0 ? opts.refundCents : 0;
    if ((opts.refund && a.depositPaidCents > 0) || partial > 0) {
      try {
        refunded = await this.refundDeposit(a.id, partial || undefined);
      } catch (e) {
        // Le rendez-vous reste annulé : l'équipe est prévenue pour rembourser depuis l'agenda
        const msg = (e as Error).message;
        this.logger.error(`Remboursement automatique impossible pour ${a.number} : ${msg}`);
        await this.alertAdmins(a, `Remboursement à faire : ${a.number}`, `Le rendez-vous ${a.number} (${a.customerName}) a été annulé mais le remboursement automatique a échoué (${msg}). Remboursez-le depuis l'agenda.`, partial || a.depositPaidCents - a.depositRefundedCents);
        if (opts.by === 'ADMIN') throw new ServiceUnavailableException(`Rendez-vous annulé, mais le remboursement a échoué : ${msg}. Réessayez avec le bouton « Rembourser ».`);
      }
    }
    const fresh = await this.prisma.appointment.findUniqueOrThrow({ where: { id: a.id }, include: INCLUDE });
    if (opts.notify && a.status !== 'PENDING_PAYMENT') {
      await this.notifyCustomer(fresh, opts.declined ? 'appointment.declined' : 'appointment.cancelled', { reason: opts.reason, refundCents: refunded });
    }
    if (opts.by === 'CUSTOMER') {
      await this.notifications.notifyAdmins(a.tenantId, 'admin.appointment.cancelled', { appointment: this.templateAppointment(fresh) }, { url: `/admin/agenda?open=${a.id}` });
    }
    await this.notifyWaitlist(a.tenantId, a.serviceId, a.startAt);
  }

  /**
   * Rembourse tout ce qui a été payé en ligne et pas encore rendu (ou `amountCents` au plus).
   * Verrou optimiste posé AVANT l'appel à Stripe, libéré si Stripe refuse : jamais deux remboursements.
   */
  private async refundDeposit(appointmentId: string, amountCents?: number): Promise<number> {
    const a = await this.prisma.appointment.findUniqueOrThrow({ where: { id: appointmentId } });
    const refundable = Math.min(a.depositPaidCents - a.depositRefundedCents, amountCents ?? Number.MAX_SAFE_INTEGER);
    if (refundable <= 0) return 0;
    const after = a.depositRefundedCents + refundable;
    const claim = await this.prisma.appointment.updateMany({ where: { id: a.id, depositRefundedCents: a.depositRefundedCents }, data: { depositRefundedCents: after } });
    if (!claim.count) throw new ConflictException('Un remboursement est déjà en cours sur ce rendez-vous. Actualisez la page.');
    if (a.stripePaymentIntentId && !a.stripePaymentIntentId.startsWith('sim_')) {
      try {
        if (!this.stripe.enabled) throw new ServiceUnavailableException('Stripe n’est pas configuré sur le serveur');
        const tenant = await this.tenants.getById(a.tenantId);
        await this.stripe.refund(a.stripePaymentIntentId, refundable, { appointmentId: a.id, nonce: String(a.depositRefundedCents) }, tenant.stripeAccountId);
      } catch (e) {
        await this.prisma.appointment.updateMany({ where: { id: a.id, depositRefundedCents: after }, data: { depositRefundedCents: a.depositRefundedCents } });
        throw e;
      }
    }
    return refundable;
  }

  /** Remboursement manuel depuis l'agenda (geste commercial, échec du remboursement automatique, annulation tardive…) */
  async adminRefund(tenantId: string, id: string, amountCents?: number) {
    const a = await this.prisma.appointment.findFirst({ where: { id, tenantId }, include: INCLUDE });
    if (!a) throw new NotFoundException('Rendez-vous introuvable');
    if (a.depositPaidCents - a.depositRefundedCents <= 0) throw new BadRequestException('Aucun paiement en ligne à rembourser sur ce rendez-vous');
    // La cliente reçoit le reçu de remboursement de Stripe (e-mail automatique si activé dans Stripe)
    await this.refundDeposit(a.id, amountCents);
    return this.adminGet(tenantId, id);
  }

  /** Webhook `charge.refunded` : remboursement fait depuis le tableau de bord Stripe → on aligne le rendez-vous */
  async syncStripeRefund(paymentIntentId: string, refundedOnStripeCents: number) {
    const a = await this.prisma.appointment.findUnique({ where: { stripePaymentIntentId: paymentIntentId } });
    if (!a) return;
    const target = Math.min(refundedOnStripeCents, a.depositPaidCents);
    if (target > a.depositRefundedCents) {
      await this.prisma.appointment.updateMany({ where: { id: a.id, depositRefundedCents: a.depositRefundedCents }, data: { depositRefundedCents: target } });
    }
  }

  /** Webhook `charge.dispute.created` : contestation bancaire → alerte immédiate */
  async onDispute(paymentIntentId: string, amountCents: number, reason: string) {
    const a = await this.prisma.appointment.findUnique({ where: { stripePaymentIntentId: paymentIntentId } });
    if (!a) return;
    await this.alertAdmins(a, `Paiement contesté : ${a.number}`, `${a.customerName} a contesté son paiement auprès de sa banque (motif : ${reason}). Répondez depuis le tableau de bord Stripe avant la date limite.`, amountCents);
  }

  /** Alerte « paiement » à l'équipe (e-mail + notification) */
  private async alertAdmins(a: { id: string; tenantId: string }, title: string, message: string, amountCents?: number) {
    await this.notifications.notifyAdmins(a.tenantId, 'admin.payment.alert', { title, message, amountCents }, { url: `/admin/agenda?open=${a.id}` });
  }

  /** Libère les créneaux dont l'acompte n'a pas été réglé à temps (tâche planifiée) */
  async expireHolds(): Promise<number> {
    const stale = await this.prisma.appointment.findMany({ where: { status: 'PENDING_PAYMENT', holdExpiresAt: { lt: new Date() } }, include: INCLUDE });
    for (const a of stale) {
      await this.cancelInternal(a, { by: 'SYSTEM', reason: 'Acompte non réglé dans le délai imparti', refund: false, notify: false }).catch((e) => this.logger.warn(`Expiration RDV ${a.number} : ${(e as Error).message}`));
    }
    return stale.length;
  }

  // ═══════════════════════════ Rappels ════════════════════════════════════════

  /** Rappels automatiques (J-1 et H-2 par défaut) par e-mail + notification push, une seule fois chacun */
  async sendReminders(): Promise<number> {
    const now = Date.now();
    const upcoming = await this.prisma.appointment.findMany({
      where: { status: 'CONFIRMED', startAt: { gt: new Date(now), lte: new Date(now + 49 * 3_600_000) } },
      include: INCLUDE,
    });
    let sent = 0;
    for (const a of upcoming) {
      const settings = await this.tenants.getSettings(a.tenantId);
      for (const minutes of settings.booking.reminders as number[]) {
        const key = String(minutes);
        const triggerAt = a.startAt.getTime() - minutes * 60_000;
        if (now < triggerAt || a.remindersSent.includes(key)) continue;
        // Réservation faite après l'heure du rappel (ex. RDV pris 5 h à l'avance pour le rappel J-1) : inutile
        const skip = a.createdAt.getTime() > triggerAt;
        const claimed = await this.prisma.appointment.updateMany({ where: { id: a.id, NOT: { remindersSent: { has: key } } }, data: { remindersSent: { push: key } } });
        if (!claimed.count || skip) continue;
        await this.notifyCustomer(a, 'appointment.reminder', { when: this.whenLabel(a, minutes) });
        sent++;
      }
    }
    return sent;
  }

  private whenLabel(a: AppointmentFull, minutes: number) {
    const en = a.locale === 'en';
    if (minutes >= 1440) return en ? 'tomorrow' : 'demain';
    return en ? 'today' : 'aujourd’hui';
  }

  // ═══════════════════════════ Liste d'attente ════════════════════════════════

  async joinWaitlist(tenant: Tenant, dto: { serviceId: string; date: string; email: string; locale?: string }, userId?: string) {
    const service = await this.prisma.service.findFirst({ where: { id: dto.serviceId, tenantId: tenant.id, isActive: true } });
    if (!service) throw new NotFoundException('Prestation introuvable');
    await this.prisma.waitlistEntry.upsert({
      where: { serviceId_email_date: { serviceId: dto.serviceId, email: dto.email.toLowerCase(), date: dto.date } },
      create: { tenantId: tenant.id, serviceId: dto.serviceId, email: dto.email.toLowerCase(), date: dto.date, userId, locale: dto.locale ?? tenant.defaultLocale },
      update: { notifiedAt: null },
    });
    return { joined: true };
  }

  private async notifyWaitlist(tenantId: string, serviceId: string, freedStart: Date) {
    try {
      const tenant = await this.tenants.getById(tenantId);
      if (freedStart.getTime() < Date.now()) return;
      const date = DateTime.fromJSDate(freedStart, { zone: tenant.timezone }).toISODate()!;
      const entries = await this.prisma.waitlistEntry.findMany({ where: { tenantId, serviceId, date, notifiedAt: null } });
      if (!entries.length) return;
      const service = await this.prisma.service.findUniqueOrThrow({ where: { id: serviceId } });
      for (const entry of entries) {
        await this.notifications.notify(
          tenantId,
          'waitlist.available',
          { userId: entry.userId, email: entry.email, locale: entry.locale },
          {
            serviceName: t(service.name, entry.locale),
            date: DateTime.fromISO(date).setLocale(entry.locale).toLocaleString({ weekday: 'long', day: 'numeric', month: 'long' }),
            bookingUrl: await this.tenants.webUrl(tenantId, `/rendez-vous?service=${service.slug}&date=${date}`),
          },
          { category: 'appointments', url: `/rendez-vous?service=${service.slug}&date=${date}` },
        );
        await this.prisma.waitlistEntry.update({ where: { id: entry.id }, data: { notifiedAt: new Date() } });
      }
    } catch (e) {
      this.logger.warn(`Liste d'attente non notifiée : ${(e as Error).message}`);
    }
  }

  // ═══════════════════════════ Admin : agenda ═════════════════════════════════

  async agenda(tenantId: string, q: AgendaQuery) {
    const from = q.from ? new Date(q.from) : DateTime.now().startOf('month').toJSDate();
    const to = q.to ? new Date(q.to) : DateTime.now().endOf('month').toJSDate();
    const where: Prisma.AppointmentWhereInput = {
      tenantId,
      startAt: { gte: from, lte: to },
      ...(q.status?.length ? { status: { in: q.status as Prisma.EnumAppointmentStatusFilter['in'] } } : { status: { not: 'PENDING_PAYMENT' } }),
      ...(q.userId ? { userId: q.userId } : {}),
      ...(q.q ? { OR: [{ customerName: { contains: q.q, mode: 'insensitive' } }, { customerEmail: { contains: q.q, mode: 'insensitive' } }, { number: { contains: q.q, mode: 'insensitive' } }] } : {}),
    };
    const rows = await this.prisma.appointment.findMany({ where, include: INCLUDE, orderBy: { startAt: 'asc' }, take: 1000 });
    const tenant = await this.tenants.getById(tenantId);
    const settings = await this.tenants.getSettings(tenantId);
    return rows.map((a) => this.present(a, tenant, settings, true));
  }

  /** Historique complet : liste paginée, compteurs par vue et totaux encaissés sur la sélection */
  async history(tenantId: string, q: AppointmentHistoryQuery) {
    const p = paginate(q.page, q.pageSize ?? 25);
    const view = q.view ?? 'all';
    const where = this.historyWhere(tenantId, q, view);
    const [rows, total, sums, counts] = await Promise.all([
      this.prisma.appointment.findMany({ where, include: INCLUDE, orderBy: { startAt: view === 'upcoming' ? 'asc' : 'desc' }, skip: p.skip, take: p.take }),
      this.prisma.appointment.count({ where }),
      this.prisma.appointment.aggregate({ where, _sum: { priceCents: true, depositPaidCents: true, depositRefundedCents: true, onSitePaidCents: true } }),
      Promise.all(HISTORY_VIEWS.map(async (v) => [v, await this.prisma.appointment.count({ where: this.historyWhere(tenantId, q, v) })] as const)),
    ]);
    const tenant = await this.tenants.getById(tenantId);
    const settings = await this.tenants.getSettings(tenantId);
    const online = (sums._sum.depositPaidCents ?? 0) - (sums._sum.depositRefundedCents ?? 0);
    const onSite = sums._sum.onSitePaidCents ?? 0;
    return {
      ...paged(rows.map((a) => this.present(a, tenant, settings, true)), total, p.page, p.pageSize),
      viewCounts: Object.fromEntries(counts),
      totals: { priceCents: sums._sum.priceCents ?? 0, onlineCents: online, refundedCents: sums._sum.depositRefundedCents ?? 0, onSiteCents: onSite, collectedCents: online + onSite },
    };
  }

  async exportHistoryCsv(tenantId: string, q: AppointmentHistoryQuery): Promise<ExportSpec> {
    const found = await this.prisma.appointment.findMany({ where: this.historyWhere(tenantId, q, q.view ?? 'all'), include: INCLUDE, orderBy: { startAt: 'desc' }, take: 10_000 });
    const tenant = await this.tenants.getById(tenantId);
    const fmt = (d: Date | null) => (d ? DateTime.fromJSDate(d, { zone: tenant.timezone }).toFormat('dd/MM/yyyy HH:mm') : '');
    const eurc = (c: number) => (c / 100).toFixed(2).replace('.', ',');
    const rows = found.map((a) => ({
      Numero: a.number,
      Date: fmt(a.startAt),
      Prestation: t(a.service.name, 'fr'),
      Cliente: a.customerName,
      Email: a.customerEmail,
      Telephone: a.customerPhone ?? '',
      Statut: STATUS_FR[a.status] ?? a.status,
      Origine: a.source,
      'Prix (EUR)': eurc(a.priceCents),
      'Paye en ligne (EUR)': eurc(a.depositPaidCents),
      'Paye en ligne le': fmt(a.depositPaidAt),
      'Rembourse (EUR)': eurc(a.depositRefundedCents),
      'Encaisse au salon (EUR)': eurc(a.onSitePaidCents),
      'Moyen au salon': a.onSiteMethod ? METHOD_FR[a.onSiteMethod] ?? a.onSiteMethod : '',
      'Total encaisse (EUR)': eurc(this.collectedOf(a)),
      'Reste a payer (EUR)': eurc(this.balanceOf(a)),
      Realise_le: fmt(a.completedAt),
      Annule_le: fmt(a.cancelledAt),
      Motif: a.cancelReason ?? '',
    }));
    const collected = found.reduce((s, a) => s + this.collectedOf(a), 0);
    const refunded = found.reduce((s, a) => s + a.depositRefundedCents, 0);
    const VIEW_FR: Record<string, string> = { upcoming: 'À venir', 'to-close': 'À clôturer', done: 'Terminés', cancelled: 'Annulés' };
    const filters = [q.view && q.view !== 'all' ? VIEW_FR[q.view] : '', q.from ? `Depuis le ${frDate(q.from, false, tenant.timezone)}` : '', q.to ? `Jusqu'au ${frDate(q.to, false, tenant.timezone)}` : '', q.q ? `Recherche « ${q.q} »` : ''].filter(Boolean);
    const money = (v: unknown) => (String(v) === '0,00' ? '—' : `${String(v)} €`);
    return {
      rows,
      pdf: {
        title: 'Historique des rendez-vous',
        subtitle: filters.length ? filters.join(' · ') : 'Tous les rendez-vous',
        landscape: true,
        summary: [
          { label: 'Rendez-vous', value: String(found.length) },
          { label: 'Total encaissé', value: eur(collected / 100) },
          { label: 'Remboursé', value: eur(refunded / 100) },
        ],
        columns: [
          { key: 'Date', label: 'Date', w: 1.5 },
          { key: 'Numero', label: 'N°', w: 1.4 },
          { key: 'Prestation', label: 'Prestation', w: 2.2 },
          { key: 'Cliente', label: 'Cliente', w: 1.9 },
          { key: 'Statut', label: 'Statut', w: 1.2 },
          { key: 'Prix (EUR)', label: 'Prix', w: 1, align: 'right', fmt: money },
          { key: 'Paye en ligne (EUR)', label: 'En ligne', w: 1, align: 'right', fmt: money },
          { key: 'Encaisse au salon (EUR)', label: 'Au salon', w: 1, align: 'right', fmt: money },
          { key: 'Total encaisse (EUR)', label: 'Encaissé', w: 1.1, align: 'right', fmt: money },
          { key: 'Reste a payer (EUR)', label: 'Reste', w: 1, align: 'right', fmt: money },
        ],
      },
    };
  }

  private historyWhere(tenantId: string, q: AppointmentHistoryQuery, view: HistoryView): Prisma.AppointmentWhereInput {
    const now = new Date();
    const and: Prisma.AppointmentWhereInput[] = [{ tenantId }];
    if (q.from || q.to) and.push({ startAt: { ...(q.from ? { gte: new Date(q.from) } : {}), ...(q.to ? { lte: new Date(q.to) } : {}) } });
    if (q.userId) and.push({ userId: q.userId });
    if (q.serviceId) and.push({ serviceId: q.serviceId });
    if (q.q) and.push({ OR: [{ customerName: { contains: q.q, mode: 'insensitive' } }, { customerEmail: { contains: q.q, mode: 'insensitive' } }, { customerPhone: { contains: q.q } }, { number: { contains: q.q, mode: 'insensitive' } }] });
    if (view === 'upcoming') and.push({ status: { in: ['PENDING', 'CONFIRMED'] }, endAt: { gte: now } });
    else if (view === 'to-close') and.push({ status: { in: ['PENDING', 'CONFIRMED'] }, endAt: { lt: now } });
    else if (view === 'done') and.push({ status: { in: ['COMPLETED', 'NO_SHOW'] } });
    else if (view === 'cancelled') and.push({ status: 'CANCELLED' });
    else and.push({ status: { not: 'PENDING_PAYMENT' } });
    return { AND: and };
  }

  /** Cartes du tableau de bord : aujourd'hui, à valider, à venir */
  async todaySummary(tenantId: string) {
    const tenant = await this.tenants.getById(tenantId);
    const start = DateTime.now().setZone(tenant.timezone).startOf('day');
    const [today, pending, next] = await Promise.all([
      this.prisma.appointment.findMany({ where: { tenantId, status: { in: ['PENDING', 'CONFIRMED'] }, startAt: { gte: start.toJSDate(), lt: start.plus({ days: 1 }).toJSDate() } }, include: INCLUDE, orderBy: { startAt: 'asc' } }),
      this.prisma.appointment.count({ where: { tenantId, status: 'PENDING' } }),
      this.prisma.appointment.findMany({ where: { tenantId, status: { in: ['PENDING', 'CONFIRMED'] }, startAt: { gte: new Date() } }, include: INCLUDE, orderBy: { startAt: 'asc' }, take: 5 }),
    ]);
    const settings = await this.tenants.getSettings(tenantId);
    return {
      today: today.map((a) => this.present(a, tenant, settings, true)),
      pendingApprovals: pending,
      next: next.map((a) => this.present(a, tenant, settings, true)),
    };
  }

  async adminGet(tenantId: string, id: string) {
    const a = await this.prisma.appointment.findFirst({ where: { id, tenantId }, include: INCLUDE });
    if (!a) throw new NotFoundException('Rendez-vous introuvable');
    const history = a.userId ? await this.prisma.appointment.count({ where: { tenantId, userId: a.userId, status: 'COMPLETED' } }) : 0;
    return { ...this.present(a, await this.tenants.getById(tenantId), await this.tenants.getSettings(tenantId), true), customerCompletedCount: history };
  }

  /** Création manuelle (cliente qui réserve par téléphone) */
  async adminCreate(tenant: Tenant, dto: AdminCreateAppointmentDto) {
    const quote = await this.services.quote(tenant.id, dto.serviceId, dto.optionIds);
    const startAt = new Date(dto.startAt);
    const dims = { durationMinutes: quote.durationMinutes, bufferMinutes: quote.bufferMinutes };
    const endAt = new Date(startAt.getTime() + dims.durationMinutes * 60_000);
    const linked = dto.customerEmail ? await this.prisma.user.findUnique({ where: { tenantId_email: { tenantId: tenant.id, email: dto.customerEmail.toLowerCase() } } }) : null;
    const locale = dto.locale && tenant.locales.includes(dto.locale) ? dto.locale : linked?.locale ?? tenant.defaultLocale;

    const created = await this.prisma.$transaction(async (tx) => {
      await this.availability.lock(tx, tenant.id);
      if (!dto.force && !(await this.availability.isFreeForAdmin(tx, tenant, startAt, dims))) throw new ConflictException('Un rendez-vous existe déjà sur ce créneau (cochez « forcer » pour passer outre)');
      const number = await nextNumber(tx, tenant.id, 'appointment', 'RDV');
      return tx.appointment.create({
        data: {
          tenantId: tenant.id,
          number,
          serviceId: quote.service.id,
          userId: linked?.id,
          customerName: dto.customerName,
          customerEmail: dto.customerEmail?.toLowerCase() ?? '',
          customerPhone: dto.customerPhone,
          locale,
          startAt,
          endAt,
          blockedUntil: new Date(endAt.getTime() + dims.bufferMinutes * 60_000),
          status: dto.status ?? 'CONFIRMED',
          options: quote.optionsSnapshot as unknown as Prisma.InputJsonValue,
          priceCents: quote.priceCents,
          depositCents: 0,
          adminNotes: dto.adminNotes,
          source: 'PHONE',
        },
        include: INCLUDE,
      });
    });
    if (dto.customerEmail && dto.notifyCustomer !== false) await this.notifyCustomer(created, created.status === 'CONFIRMED' ? 'appointment.confirmed' : 'appointment.requested');
    return this.adminGet(tenant.id, created.id);
  }

  /** Glisser-déposer dans l'agenda */
  async adminMove(tenant: Tenant, id: string, dto: AdminMoveDto) {
    const a = await this.prisma.appointment.findFirst({ where: { id, tenantId: tenant.id }, include: INCLUDE });
    if (!a) throw new NotFoundException('Rendez-vous introuvable');
    if (!['PENDING', 'CONFIRMED'].includes(a.status)) throw new BadRequestException('Seuls les rendez-vous à venir peuvent être déplacés');
    const startAt = new Date(dto.startAt);
    if (dto.force) {
      const dur = a.endAt.getTime() - a.startAt.getTime();
      const buf = a.blockedUntil.getTime() - a.endAt.getTime();
      const endAt = new Date(startAt.getTime() + dur);
      await this.prisma.appointment.update({ where: { id }, data: { startAt, endAt, blockedUntil: new Date(endAt.getTime() + buf), remindersSent: [] } });
    } else {
      await this.move(tenant, a, startAt, { strict: false });
    }
    const fresh = await this.prisma.appointment.findUniqueOrThrow({ where: { id }, include: INCLUDE });
    if (dto.notifyCustomer !== false && fresh.customerEmail) await this.notifyCustomer(fresh, 'appointment.rescheduled');
    return this.adminGet(tenant.id, id);
  }

  async confirm(tenantId: string, id: string) {
    const a = await this.prisma.appointment.findFirst({ where: { id, tenantId }, include: INCLUDE });
    if (!a) throw new NotFoundException('Rendez-vous introuvable');
    if (a.status !== 'PENDING') throw new BadRequestException('Ce rendez-vous n’est pas en attente de validation');
    const updated = await this.prisma.appointment.update({ where: { id }, data: { status: 'CONFIRMED' }, include: INCLUDE });
    if (updated.customerEmail) await this.notifyCustomer(updated, 'appointment.confirmed');
    return this.adminGet(tenantId, id);
  }

  /** Refus d'une demande : la cliente est prévenue et son acompte remboursé */
  async decline(tenantId: string, id: string, reason?: string) {
    const a = await this.prisma.appointment.findFirst({ where: { id, tenantId }, include: INCLUDE });
    if (!a) throw new NotFoundException('Rendez-vous introuvable');
    if (a.status !== 'PENDING') throw new BadRequestException('Ce rendez-vous n’est pas en attente de validation');
    await this.cancelInternal(a, { by: 'ADMIN', reason, refund: true, notify: !!a.customerEmail, declined: true });
    return this.adminGet(tenantId, id);
  }

  async adminCancel(tenantId: string, id: string, dto: AdminCancelAppointmentDto) {
    const a = await this.prisma.appointment.findFirst({ where: { id, tenantId }, include: INCLUDE });
    if (!a) throw new NotFoundException('Rendez-vous introuvable');
    if (!OPEN_STATUSES.includes(a.status)) throw new BadRequestException('Ce rendez-vous est déjà clôturé');
    await this.cancelInternal(a, { by: 'ADMIN', reason: dto.reason, refund: dto.refundDeposit ?? true, notify: (dto.notifyCustomer ?? true) && !!a.customerEmail });
    return this.adminGet(tenantId, id);
  }

  async setStatus(tenantId: string, id: string, status: 'CONFIRMED' | 'COMPLETED' | 'NO_SHOW', payment?: { collectedCents?: number; method?: string }) {
    if (status === 'CONFIRMED') return this.confirm(tenantId, id);
    const a = await this.prisma.appointment.findFirst({ where: { id, tenantId } });
    if (!a) throw new NotFoundException('Rendez-vous introuvable');
    if (!['PENDING', 'CONFIRMED'].includes(a.status)) throw new BadRequestException('Statut non modifiable');
    // Réalisé : on enregistre ce qui a été encaissé au salon (par défaut, le solde restant) pour le chiffre d'affaires
    const collected = status === 'COMPLETED' ? Math.max(0, payment?.collectedCents ?? this.balanceOf(a)) : 0;
    const res = await this.prisma.appointment.updateMany({
      where: { id, status: a.status },
      data:
        status === 'COMPLETED'
          ? { status, completedAt: new Date(), onSitePaidCents: collected, onSiteMethod: collected > 0 ? payment?.method ?? 'OTHER' : null }
          : { status },
    });
    if (!res.count) throw new ConflictException('Ce rendez-vous vient d’être modifié. Actualisez la page.');
    return this.adminGet(tenantId, id);
  }

  /** Correction de l'encaissement au salon d'une prestation déjà réalisée */
  async setOnSitePayment(tenantId: string, id: string, collectedCents: number, method?: string) {
    const a = await this.prisma.appointment.findFirst({ where: { id, tenantId } });
    if (!a) throw new NotFoundException('Rendez-vous introuvable');
    if (a.status !== 'COMPLETED') throw new BadRequestException('Seule une prestation réalisée peut avoir un encaissement au salon');
    await this.prisma.appointment.update({
      where: { id },
      data: { onSitePaidCents: collectedCents, onSiteMethod: collectedCents > 0 ? method ?? a.onSiteMethod ?? 'OTHER' : null },
    });
    return this.adminGet(tenantId, id);
  }

  async setNotes(tenantId: string, id: string, adminNotes: string) {
    const res = await this.prisma.appointment.updateMany({ where: { id, tenantId }, data: { adminNotes } });
    if (!res.count) throw new NotFoundException('Rendez-vous introuvable');
    return { ok: true };
  }

  // ═══════════════════════════ Consultation (cliente) ═════════════════════════

  async listForUser(tenantId: string, userId: string, scope: 'upcoming' | 'past' | 'all', page?: number, pageSize?: number) {
    const p = paginate(page, pageSize ?? 20);
    const now = new Date();
    const where: Prisma.AppointmentWhereInput = {
      tenantId,
      userId,
      status: { not: 'PENDING_PAYMENT' },
      ...(scope === 'upcoming' ? { startAt: { gte: now }, status: { in: ['PENDING', 'CONFIRMED'] } } : {}),
      ...(scope === 'past' ? { OR: [{ startAt: { lt: now } }, { status: { in: ['CANCELLED', 'COMPLETED', 'NO_SHOW'] } }] } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.appointment.findMany({ where, include: INCLUDE, orderBy: { startAt: scope === 'upcoming' ? 'asc' : 'desc' }, skip: p.skip, take: p.take }),
      this.prisma.appointment.count({ where }),
    ]);
    const tenant = await this.tenants.getById(tenantId);
    const settings = await this.tenants.getSettings(tenantId);
    return paged(rows.map((a) => this.present(a, tenant, settings)), total, p.page, p.pageSize);
  }

  async getForUser(tenantId: string, userId: string, id: string) {
    const a = await this.prisma.appointment.findFirst({ where: { id, tenantId, userId }, include: INCLUDE });
    if (!a) throw new NotFoundException('Rendez-vous introuvable');
    return this.present(a, await this.tenants.getById(tenantId), await this.tenants.getSettings(tenantId));
  }

  /** Fichier .ics (lien signé des e-mails ou accès connecté) */
  async ics(id: string, token: string | undefined, userId?: string) {
    const a = await this.prisma.appointment.findUnique({ where: { id }, include: INCLUDE });
    if (!a) throw new NotFoundException('Rendez-vous introuvable');
    const validToken = token && token === icsToken(a.id, this.config.get<string>('JWT_ACCESS_SECRET')!);
    if (!validToken && a.userId !== userId) throw new ForbiddenException();
    const tenant = await this.tenants.getById(a.tenantId);
    const settings = await this.tenants.getSettings(a.tenantId);
    const event = this.calendarEvent(a, tenant, settings);
    return { content: buildIcs({ ...event, cancelled: a.status === 'CANCELLED' }), filename: `${a.number}.ics` };
  }

  // ═══════════════════════════ Présentation ═══════════════════════════════════

  async presentOne(id: string) {
    const a = await this.prisma.appointment.findUniqueOrThrow({ where: { id }, include: INCLUDE });
    return this.present(a, await this.tenants.getById(a.tenantId), await this.tenants.getSettings(a.tenantId));
  }

  private present(a: AppointmentFull, tenant: Tenant, settings: Awaited<ReturnType<TenantsService['getSettings']>>, admin = false) {
    const noticeH = settings.booking.cancelNoticeHours as number;
    const cancelDeadline = new Date(a.startAt.getTime() - noticeH * 3_600_000);
    const open = ['PENDING', 'CONFIRMED'].includes(a.status);
    const event = this.calendarEvent(a, tenant, settings);
    return {
      id: a.id,
      number: a.number,
      status: a.status,
      source: a.source,
      service: { id: a.service.id, slug: a.service.slug, name: a.service.name, instructions: a.service.instructions },
      startAt: a.startAt,
      endAt: a.endAt,
      durationMinutes: Math.round((a.endAt.getTime() - a.startAt.getTime()) / 60_000),
      options: a.options,
      priceCents: a.priceCents,
      depositCents: a.depositCents,
      depositPaidCents: a.depositPaidCents,
      depositRefundedCents: a.depositRefundedCents,
      balanceCents: this.balanceOf(a),
      paymentMode: paymentModeOf(a.priceCents, a.depositCents),
      customerName: a.customerName,
      customerEmail: a.customerEmail,
      customerPhone: a.customerPhone,
      customerNotes: a.customerNotes,
      inspirationUrls: a.inspirationUrls,
      holdExpiresAt: a.holdExpiresAt,
      cancelReason: a.cancelReason,
      cancelledAt: a.cancelledAt,
      createdAt: a.createdAt,
      userId: a.userId,
      policy: { cancelNoticeHours: noticeH, cancelDeadline, depositRefundableOnCancel: settings.booking.depositRefundableOnCancel },
      canCancel: open && a.startAt.getTime() > Date.now(),
      canCancelFree: open && Date.now() <= cancelDeadline.getTime(),
      canReschedule: open && Date.now() <= cancelDeadline.getTime(),
      googleCalendarUrl: googleCalendarUrl(event),
      icsUrl: this.icsUrl(a),
      ...(admin
        ? {
            adminNotes: a.adminNotes,
            locale: a.locale,
            depositPaidAt: a.depositPaidAt,
            onSitePaidCents: a.onSitePaidCents,
            onSiteMethod: a.onSiteMethod,
            completedAt: a.completedAt,
            collectedCents: this.collectedOf(a),
          }
        : {}),
    };
  }

  /** Ce qui reste à régler : prix − payé en ligne (net des remboursements) − encaissé au salon */
  private balanceOf(a: { priceCents: number; depositPaidCents: number; depositRefundedCents: number; onSitePaidCents: number }) {
    return Math.max(0, a.priceCents - (a.depositPaidCents - a.depositRefundedCents) - a.onSitePaidCents);
  }

  /** Total réellement encaissé pour ce rendez-vous (en ligne net + salon) */
  private collectedOf(a: { depositPaidCents: number; depositRefundedCents: number; onSitePaidCents: number }) {
    return Math.max(0, a.depositPaidCents - a.depositRefundedCents) + a.onSitePaidCents;
  }

  /** Données communes aux modèles d'e-mail et de push */
  templateAppointment(a: AppointmentFull) {
    const mins = Math.round((a.endAt.getTime() - a.startAt.getTime()) / 60_000);
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    const durationLabel = h ? (m ? (a.locale === 'en' ? `${h} h ${m} min` : `${h} h ${String(m).padStart(2, '0')}`) : `${h} h`) : `${m} min`;
    return {
      id: a.id,
      number: a.number,
      serviceName: t(a.service.name, a.locale),
      startAt: a.startAt,
      endAt: a.endAt,
      durationLabel,
      customerName: a.customerName,
      customerPhone: a.customerPhone ?? '',
      depositPaidCents: a.depositPaidCents,
      priceCents: a.priceCents,
      paymentMode: paymentModeOf(a.priceCents, a.depositCents),
      balanceCents: this.balanceOf(a),
      isFullyPaid: a.priceCents > 0 && this.balanceOf(a) === 0,
    };
  }

  private async notifyCustomer(a: AppointmentFull, key: string, extra: Record<string, unknown> = {}) {
    if (!a.customerEmail) return;
    const settings = await this.tenants.getSettings(a.tenantId);
    const path = `/compte/rendez-vous/${a.id}`;
    await this.notifications.notify(
      a.tenantId,
      key,
      { userId: a.userId, email: a.customerEmail, locale: a.locale, name: a.customerName.split(' ')[0] },
      {
        customer: { firstName: a.customerName.split(' ')[0] },
        appointment: this.templateAppointment(a),
        appointmentUrl: await this.tenants.webUrl(a.tenantId, path),
        icsUrl: this.icsUrl(a),
        location: t(settings.booking.location, a.locale),
        instructions: t(a.service.instructions, a.locale),
        webUrl: await this.tenants.webUrl(a.tenantId),
        ...extra,
      },
      { category: 'appointments', url: path },
    );
  }

  private calendarEvent(a: AppointmentFull, tenant: Tenant, settings: Awaited<ReturnType<TenantsService['getSettings']>>) {
    const options = (a.options as { name: unknown }[]).map((o) => t(o.name, a.locale)).filter(Boolean);
    const instructions = t(a.service.instructions, a.locale);
    return {
      uid: `${a.id}@${tenant.slug}`,
      title: `${t(a.service.name, a.locale)} — ${settings.shop.tradeName ?? tenant.name}`,
      description: [options.length ? options.join(', ') : '', instructions].filter(Boolean).join('\n'),
      location: t(settings.booking.location, a.locale),
      startAt: a.startAt,
      endAt: a.endAt,
      alarmMinutes: 120,
      sequence: Math.floor(a.updatedAt.getTime() / 1000),
    };
  }

  private icsUrl(a: { id: string }) {
    return `${this.config.get<string>('API_URL')}/booking/ics/${a.id}?t=${icsToken(a.id, this.config.get<string>('JWT_ACCESS_SECRET')!)}`;
  }

  private isFreeCancel(a: { startAt: Date }, noticeHours: number) {
    return a.startAt.getTime() - Date.now() >= noticeHours * 3_600_000;
  }
}
