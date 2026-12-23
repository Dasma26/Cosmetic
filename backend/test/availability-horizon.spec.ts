import { DateTime } from 'luxon';
import { describe, expect, it } from 'vitest';
import { AvailabilityService } from '../src/modules/booking/availability.service';

const ZONE = 'Europe/Paris';
const svc = new AvailabilityService({} as never, {} as never);
const rules = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, startTime: '09:00', endTime: '18:00', capacity: 1 })) as never;
const now = new Date('2026-12-23T17:00:00Z');
const free = (iso: string, p: { maxHorizonDays: number; exceptions?: unknown[] }) =>
  svc
    .slotsForDay({ rules, exceptions: (p.exceptions ?? []) as never, appointments: [] }, { durationMinutes: 60, bufferMinutes: 0, stepMinutes: 30, now, minNoticeHours: 2, maxHorizonDays: p.maxHorizonDays, day: DateTime.fromISO(iso, { zone: ZONE }) })
    .filter((s) => s.available).length;
/** Congé « journées entières » tel que l'écran admin l'envoie : 00:00 du premier jour → 23:59 du dernier (heure de Paris) */
const wholeDays = (from: string, to: string) => ({ type: 'CLOSED', startAt: DateTime.fromISO(`${from}T00:00`, { zone: ZONE }).toJSDate(), endAt: DateTime.fromISO(`${to}T23:59`, { zone: ZONE }).toJSDate(), capacity: 1 });

describe('Horizon de réservation', () => {
  it('2027 est réservable avec un horizon d’un an, pas avec un horizon court', () => {
    expect(free('2027-01-12', { maxHorizonDays: 365 })).toBeGreaterThan(0);
    expect(free('2027-09-14', { maxHorizonDays: 365 })).toBeGreaterThan(0);
    expect(free('2027-12-28', { maxHorizonDays: 730 })).toBeGreaterThan(0);
    expect(free('2027-01-12', { maxHorizonDays: 7 })).toBe(0);
    expect(free('2027-12-28', { maxHorizonDays: 365 })).toBe(0);
  });
});

describe('Congés en journées entières', () => {
  it('bloquent tous les créneaux du jour et seulement ceux-là', () => {
    const exceptions = [wholeDays('2027-01-12', '2027-01-12')];
    expect(free('2027-01-12', { maxHorizonDays: 365, exceptions })).toBe(0);
    expect(free('2027-01-11', { maxHorizonDays: 365, exceptions })).toBeGreaterThan(0);
    expect(free('2027-01-13', { maxHorizonDays: 365, exceptions })).toBeGreaterThan(0);
  });
  it('bloquent chaque jour d’une période de plusieurs jours (y compris le dernier)', () => {
    const exceptions = [wholeDays('2027-02-01', '2027-02-14')];
    for (const day of ['2027-02-01', '2027-02-07', '2027-02-14']) expect(free(day, { maxHorizonDays: 365, exceptions })).toBe(0);
    expect(free('2027-01-31', { maxHorizonDays: 365, exceptions })).toBeGreaterThan(0);
    expect(free('2027-02-15', { maxHorizonDays: 365, exceptions })).toBeGreaterThan(0);
  });
  it('tiennent compte du passage à l’heure d’été', () => {
    const exceptions = [wholeDays('2027-03-28', '2027-03-28')];
    expect(free('2027-03-28', { maxHorizonDays: 365, exceptions })).toBe(0);
    expect(free('2027-03-29', { maxHorizonDays: 365, exceptions })).toBeGreaterThan(0);
  });
  it('une simple plage horaire laisse le reste de la journée réservable', () => {
    const exceptions = [{ type: 'BLOCKED', startAt: DateTime.fromISO('2027-01-12T12:00', { zone: ZONE }).toJSDate(), endAt: DateTime.fromISO('2027-01-12T23:59', { zone: ZONE }).toJSDate(), capacity: 1 }];
    expect(free('2027-01-12', { maxHorizonDays: 365, exceptions })).toBeGreaterThan(0);
  });
});
