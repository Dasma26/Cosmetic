import { DateTime } from 'luxon';
import { describe, expect, it } from 'vitest';
import { AvailabilityService } from '../src/modules/booking/availability.service';
import { buildIcs, icsToken } from '../src/modules/booking/ics.util';
import { ContentService } from '../src/modules/content/content.service';
import { missingLocales, t } from '../src/common/utils';

const ZONE = 'Europe/Paris';
const at = (iso: string) => DateTime.fromISO(iso, { zone: ZONE }).toJSDate();
const hhmm = (d: Date) => DateTime.fromJSDate(d, { zone: ZONE }).toFormat('HH:mm');

describe('Disponibilités', () => {
  const svc = new AvailabilityService({} as never, {} as never);
  const day = DateTime.fromISO('2027-01-12', { zone: ZONE }); // mardi
  const base = { stepMinutes: 30, now: new Date('2027-01-01T00:00:00Z'), minNoticeHours: 24, maxHorizonDays: 60, day };
  const rules = [{ weekday: 2, startTime: '09:00', endTime: '18:00', capacity: 1 }] as never;

  it('ne propose que des créneaux compatibles avec un rendez-vous existant (pause incluse)', () => {
    const slots = svc.slotsForDay({ rules, exceptions: [], appointments: [{ id: 'a', startAt: at('2027-01-12T10:00'), blockedUntil: at('2027-01-12T13:15') }] }, { ...base, durationMinutes: 150, bufferMinutes: 15 });
    expect(slots.filter((s) => s.available).map((s) => hhmm(s.startAt))).toEqual(['13:30', '14:00', '14:30', '15:00', '15:30']);
  });

  it('ferme complètement un jour de congé', () => {
    const exceptions = [{ type: 'CLOSED', startAt: day.startOf('day').toJSDate(), endAt: day.endOf('day').toJSDate(), capacity: 1 }] as never;
    const slots = svc.slotsForDay({ rules, exceptions, appointments: [] }, { ...base, durationMinutes: 60, bufferMinutes: 0 });
    expect(slots.some((s) => s.available)).toBe(false);
  });

  it('respecte le délai minimum de réservation', () => {
    const slots = svc.slotsForDay({ rules, exceptions: [], appointments: [] }, { ...base, now: at('2027-01-12T08:00'), durationMinutes: 60, bufferMinutes: 0 });
    expect(slots.some((s) => s.available)).toBe(false);
  });
});

describe('Calendrier (.ics)', () => {
  it('échappe les caractères spéciaux et signe le lien', () => {
    const ics = buildIcs({ uid: 'x@y', title: 'RDV', description: 'a,b\nc', location: 'Paris', startAt: new Date('2027-01-12T09:00:00Z'), endAt: new Date('2027-01-12T11:00:00Z'), alarmMinutes: 120, sequence: 1 });
    expect(ics).toContain('DESCRIPTION:a\\,b\\nc');
    expect(icsToken('id', 'secret')).toBe(icsToken('id', 'secret'));
    expect(icsToken('id', 'secret')).not.toBe(icsToken('id2', 'secret'));
  });
});

describe('Textes multilingues', () => {
  it('replie sur le français puis signale les traductions manquantes', () => {
    expect(t({ fr: 'Bonjour' }, 'en')).toBe('Bonjour');
    expect(missingLocales({ fr: 'Bonjour', en: ' ' }, ['fr', 'en'])).toEqual(['en']);
  });

  it('localise récursivement sans toucher aux autres objets', () => {
    const content = new ContentService(...(Array(6).fill({}) as [never, never, never, never, never, never]));
    const out = content.localize({ title: { fr: 'Salut', en: 'Hi' }, items: [{ label: { fr: 'a' } }], theme: { light: { x: '#fff' } } }, 'en', ['fr', 'en']);
    expect(out).toEqual({ title: 'Hi', items: [{ label: 'a' }], theme: { light: { x: '#fff' } } });
  });
});
