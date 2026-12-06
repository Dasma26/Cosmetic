import { BadRequestException, Injectable } from '@nestjs/common';
import type { AvailabilityException, AvailabilityRule, Prisma, PrismaClient, Tenant } from '@prisma/client';
import { DateTime } from 'luxon';
import { PrismaService } from '../../prisma/prisma.service';
import { TenantsService } from '../tenants/tenants.service';

type Db = PrismaClient | Prisma.TransactionClient;

export interface Dimensions {
  /** Durée totale (prestation + options) */
  durationMinutes: number;
  /** Temps de pause bloqué après la prestation */
  bufferMinutes: number;
}

export interface DayContext {
  rules: AvailabilityRule[];
  exceptions: AvailabilityException[];
  appointments: { id: string; startAt: Date; blockedUntil: Date }[];
}

export interface Slot {
  startAt: Date;
  endAt: Date;
  available: boolean;
}

/** Statuts qui occupent le calendrier (un paiement d'acompte en cours garde le créneau pendant le délai de blocage) */
const ACTIVE_STATUSES = ['PENDING', 'CONFIRMED'] as const;

@Injectable()
export class AvailabilityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantsService,
  ) {}

  async loadContext(db: Db, tenantId: string, from: Date, to: Date, ignoreAppointmentId?: string): Promise<DayContext> {
    const [rules, exceptions, appointments] = await Promise.all([
      db.availabilityRule.findMany({ where: { tenantId } }),
      db.availabilityException.findMany({ where: { tenantId, startAt: { lt: to }, endAt: { gt: from } } }),
      db.appointment.findMany({
        where: {
          tenantId,
          startAt: { lt: to },
          blockedUntil: { gt: from },
          ...(ignoreAppointmentId ? { NOT: { id: ignoreAppointmentId } } : {}),
          OR: [{ status: { in: [...ACTIVE_STATUSES] } }, { status: 'PENDING_PAYMENT', holdExpiresAt: { gt: new Date() } }],
        },
        select: { id: true, startAt: true, blockedUntil: true },
      }),
    ]);
    return { rules, exceptions, appointments };
  }

  /**
   * Créneaux d'une journée (fuseau de la boutique, Europe/Paris par défaut), calculés à partir de :
   * horaires hebdomadaires, congés / plages bloquées / ouvertures exceptionnelles, capacité (postes),
   * rendez-vous existants (+ temps de pause), délai minimum de réservation et horizon maximum.
   */
  slotsForDay(
    ctx: DayContext,
    p: Dimensions & { day: DateTime; stepMinutes: number; now: Date; minNoticeHours: number; maxHorizonDays: number },
  ): Slot[] {
    const dayStart = p.day.startOf('day');
    const dayEnd = p.day.endOf('day');
    const nowMs = p.now.getTime();
    const earliest = nowMs + p.minNoticeHours * 3_600_000;
    const horizonMs = DateTime.fromMillis(nowMs, { zone: p.day.zone }).plus({ days: p.maxHorizonDays }).endOf('day').toMillis();
    if (dayStart.toMillis() > horizonMs) return [];

    // Fenêtres d'ouverture
    type Window = { start: number; end: number; capacity: number };
    const windows: Window[] = ctx.rules
      .filter((r) => r.weekday === dayStart.weekday)
      .map((r) => {
        const [sh, sm] = r.startTime.split(':').map(Number);
        const [eh, em] = r.endTime.split(':').map(Number);
        return { start: dayStart.set({ hour: sh, minute: sm }).toMillis(), end: dayStart.set({ hour: eh, minute: em }).toMillis(), capacity: r.capacity };
      });
    const closed: [number, number][] = [];
    for (const e of ctx.exceptions) {
      const s = Math.max(e.startAt.getTime(), dayStart.toMillis());
      const en = Math.min(e.endAt.getTime(), dayEnd.toMillis());
      if (en <= s) continue;
      if (e.type === 'OPEN') windows.push({ start: s, end: en, capacity: e.capacity });
      else closed.push([s, en]);
    }

    const durMs = p.durationMinutes * 60_000;
    const blockMs = (p.durationMinutes + p.bufferMinutes) * 60_000;
    const stepMs = Math.max(5, p.stepMinutes) * 60_000;
    const seen = new Map<number, Slot>();

    for (const w of windows) {
      for (let start = w.start; start + durMs <= w.end; start += stepMs) {
        const end = start + durMs;
        if (seen.get(start)?.available) continue;
        let available = start >= earliest && start <= horizonMs;
        if (available && closed.some(([a, b]) => start < b && end > a)) available = false;
        if (available) {
          const concurrent = this.maxConcurrent(ctx.appointments, start, start + blockMs);
          if (concurrent >= w.capacity) available = false;
        }
        seen.set(start, { startAt: new Date(start), endAt: new Date(end), available });
      }
    }
    return [...seen.values()].sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
  }

  /** Nombre maximal de rendez-vous simultanés dans l'intervalle [from, to) */
  private maxConcurrent(appointments: { startAt: Date; blockedUntil: Date }[], from: number, to: number) {
    const events: [number, number][] = [];
    for (const a of appointments) {
      const s = Math.max(a.startAt.getTime(), from);
      const e = Math.min(a.blockedUntil.getTime(), to);
      if (e > s) events.push([s, 1], [e, -1]);
    }
    events.sort((x, y) => x[0] - y[0] || x[1] - y[1]); // fins avant débuts à égalité
    let current = 0;
    let max = 0;
    for (const [, delta] of events) {
      current += delta;
      max = Math.max(max, current);
    }
    return max;
  }

  /** Créneaux libres d'un jour donné (YYYY-MM-DD) */
  async daySlots(tenant: Tenant, date: string, dims: Dimensions, ignoreAppointmentId?: string): Promise<Slot[]> {
    const settings = await this.tenants.getSettings(tenant.id);
    const day = DateTime.fromISO(date, { zone: tenant.timezone });
    if (!day.isValid) throw new BadRequestException('Date invalide');
    const ctx = await this.loadContext(this.prisma, tenant.id, day.startOf('day').toJSDate(), day.endOf('day').plus({ hours: 12 }).toJSDate(), ignoreAppointmentId);
    return this.slotsForDay(ctx, { ...dims, day, stepMinutes: settings.booking.slotStepMinutes, now: new Date(), minNoticeHours: settings.booking.minNoticeHours, maxHorizonDays: settings.booking.maxHorizonDays });
  }

  /** Calendrier du mois : nombre de créneaux libres par jour (jours grisés si 0) */
  async monthAvailability(tenant: Tenant, month: string, dims: Dimensions) {
    const settings = await this.tenants.getSettings(tenant.id);
    const first = DateTime.fromISO(`${month}-01`, { zone: tenant.timezone });
    if (!first.isValid) throw new BadRequestException('Mois invalide (AAAA-MM)');
    const ctx = await this.loadContext(this.prisma, tenant.id, first.startOf('month').toJSDate(), first.endOf('month').plus({ hours: 12 }).toJSDate());
    const days: { date: string; slots: number; available: boolean }[] = [];
    for (let d = first; d.hasSame(first, 'month'); d = d.plus({ days: 1 })) {
      const slots = this.slotsForDay(ctx, { ...dims, day: d, stepMinutes: settings.booking.slotStepMinutes, now: new Date(), minNoticeHours: settings.booking.minNoticeHours, maxHorizonDays: settings.booking.maxHorizonDays });
      const count = slots.filter((s) => s.available).length;
      days.push({ date: d.toISODate()!, slots: count, available: count > 0 });
    }
    return days;
  }

  /** Revalidation d'un créneau — à appeler DANS la transaction verrouillée avant toute création / déplacement */
  async assertSlotFree(db: Db, tenant: Tenant, startAt: Date, dims: Dimensions, ignoreAppointmentId?: string) {
    const settings = await this.tenants.getSettings(tenant.id);
    const day = DateTime.fromJSDate(startAt, { zone: tenant.timezone });
    const ctx = await this.loadContext(db, tenant.id, day.startOf('day').toJSDate(), day.endOf('day').plus({ hours: 12 }).toJSDate(), ignoreAppointmentId);
    const slots = this.slotsForDay(ctx, { ...dims, day, stepMinutes: settings.booking.slotStepMinutes, now: new Date(), minNoticeHours: settings.booking.minNoticeHours, maxHorizonDays: settings.booking.maxHorizonDays });
    const slot = slots.find((s) => s.startAt.getTime() === startAt.getTime());
    return !!slot?.available;
  }

  /** Sans contrainte de délai : pour une création manuelle par l'administratrice (cliente au téléphone) */
  async isFreeForAdmin(db: Db, tenant: Tenant, startAt: Date, dims: Dimensions, ignoreAppointmentId?: string) {
    const day = DateTime.fromJSDate(startAt, { zone: tenant.timezone });
    const ctx = await this.loadContext(db, tenant.id, day.startOf('day').toJSDate(), day.endOf('day').plus({ hours: 12 }).toJSDate(), ignoreAppointmentId);
    const blockedUntil = startAt.getTime() + (dims.durationMinutes + dims.bufferMinutes) * 60_000;
    const openCapacity = Math.max(1, ...ctx.rules.filter((r) => r.weekday === day.weekday).map((r) => r.capacity), ...ctx.exceptions.filter((e) => e.type === 'OPEN').map((e) => e.capacity));
    return this.maxConcurrent(ctx.appointments, startAt.getTime(), blockedUntil) < openCapacity;
  }

  /** Verrou par boutique, relâché à la fin de la transaction : deux clientes ne peuvent jamais réserver le même créneau */
  async lock(tx: Prisma.TransactionClient, tenantId: string) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'booking:' + tenantId}))`;
  }

  // ─── Admin : horaires & congés ─────────────────────────────────────────────

  rules(tenantId: string) {
    return this.prisma.availabilityRule.findMany({ where: { tenantId }, orderBy: [{ weekday: 'asc' }, { startTime: 'asc' }] });
  }

  /** Remplace l'ensemble des horaires hebdomadaires */
  async replaceRules(tenantId: string, rules: { weekday: number; startTime: string; endTime: string; capacity?: number }[]) {
    for (const r of rules) {
      if (r.endTime <= r.startTime) throw new BadRequestException(`Horaire invalide : ${r.startTime} → ${r.endTime}`);
    }
    await this.prisma.$transaction([
      this.prisma.availabilityRule.deleteMany({ where: { tenantId } }),
      this.prisma.availabilityRule.createMany({ data: rules.map((r) => ({ tenantId, weekday: r.weekday, startTime: r.startTime, endTime: r.endTime, capacity: r.capacity ?? 1 })) }),
    ]);
    return this.rules(tenantId);
  }

  exceptions(tenantId: string, from?: Date) {
    return this.prisma.availabilityException.findMany({ where: { tenantId, endAt: { gte: from ?? new Date(Date.now() - 86_400_000) } }, orderBy: { startAt: 'asc' } });
  }

  createException(tenantId: string, data: { type: 'CLOSED' | 'OPEN' | 'BLOCKED'; startAt: Date; endAt: Date; capacity?: number; reason?: string }) {
    if (data.endAt <= data.startAt) throw new BadRequestException('La fin doit être postérieure au début');
    return this.prisma.availabilityException.create({ data: { tenantId, ...data } });
  }

  async removeException(tenantId: string, id: string) {
    await this.prisma.availabilityException.deleteMany({ where: { id, tenantId } });
    return { deleted: true };
  }

  /** Rendez-vous déjà pris sur une période (avertir avant de poser un congé) */
  conflicts(tenantId: string, from: Date, to: Date) {
    return this.prisma.appointment.findMany({
      where: { tenantId, startAt: { lt: to }, endAt: { gt: from }, status: { in: ['PENDING', 'CONFIRMED'] } },
      include: { service: { select: { name: true } } },
      orderBy: { startAt: 'asc' },
    });
  }
}
