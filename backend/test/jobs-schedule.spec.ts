import { describe, expect, it } from 'vitest';
import { isTransientDbCode } from '../src/common/filters/db-availability';
import { MINUTE, TICK_JOBS, dueJobs, inQuietHours, parseQuietHours, tickMinutes } from '../src/modules/jobs/schedule';

describe('pause de nuit', () => {
  const q = parseQuietHours('22-7');
  // 23/12/2026 = hiver : Paris = UTC+1
  const paris = (h: number) => new Date(Date.UTC(2026, 11, 23, h - 1, 30));
  it('22 h à 7 h (Paris) : aucune tâche', () => {
    for (const h of [22, 23, 0, 3, 6]) expect(inQuietHours(paris(h), 'Europe/Paris', q)).toBe(true);
  });
  it('7 h à 22 h : les tâches tournent', () => {
    for (const h of [7, 8, 12, 18, 21]) expect(inQuietHours(paris(h), 'Europe/Paris', q)).toBe(false);
  });
  it('l\'heure d\'été est respectée (UTC+2)', () => {
    expect(inQuietHours(new Date(Date.UTC(2027, 6, 14, 20, 30)), 'Europe/Paris', q)).toBe(true); // 22h30 Paris
    expect(inQuietHours(new Date(Date.UTC(2027, 6, 14, 5, 30)), 'Europe/Paris', q)).toBe(false); // 7h30 Paris
  });
  it('réglages : off, plage sans minuit, valeur invalide', () => {
    expect(parseQuietHours('off')).toBeNull();
    expect(inQuietHours(paris(3), 'Europe/Paris', parseQuietHours('off'))).toBe(false);
    expect(parseQuietHours('1-5')).toEqual({ start: 1, end: 5 });
    expect(inQuietHours(paris(3), 'Europe/Paris', parseQuietHours('1-5'))).toBe(true);
    expect(inQuietHours(paris(12), 'Europe/Paris', parseQuietHours('1-5'))).toBe(false);
    expect(parseQuietHours('n importe quoi')).toEqual({ start: 22, end: 7 });
    expect(parseQuietHours(undefined)).toEqual({ start: 22, end: 7 });
  });
});

describe('passages réguliers', () => {
  it('l\'intervalle est borné entre 5 et 120 minutes', () => {
    expect(tickMinutes(undefined)).toBe(15);
    expect(tickMinutes('1')).toBe(15);
    expect(tickMinutes('30')).toBe(30);
    expect(tickMinutes('9999')).toBe(120);
  });
  it('au premier passage tout est dû, puis seules les tâches fréquentes reviennent', () => {
    const last = new Map<string, number>();
    const t0 = 1_000_000_000_000;
    expect(dueJobs(t0, last, 15)).toHaveLength(TICK_JOBS.length);
    for (const j of TICK_JOBS) last.set(j.name, t0);
    const next = dueJobs(t0 + 15 * MINUTE, last, 15);
    expect(next).toEqual(['expire-orders', 'expire-appointment-holds', 'appointment-reminders', 'campaigns']);
  });
  it('les tâches horaires reviennent après une heure, celle de 2 h après deux heures', () => {
    const last = new Map<string, number>();
    const t0 = 1_000_000_000_000;
    for (const j of TICK_JOBS) last.set(j.name, t0);
    const h1 = dueJobs(t0 + 60 * MINUTE, last, 15);
    expect(h1).toContain('abandoned-carts');
    expect(h1).toContain('appointment-review-requests');
    expect(h1).not.toContain('review-requests');
    expect(dueJobs(t0 + 120 * MINUTE, last, 15)).toContain('review-requests');
  });
  it('une tâche en échec (non enregistrée) est retentée au passage suivant', () => {
    const last = new Map<string, number>();
    last.set('expire-orders', 5);
    expect(dueJobs(5 + 15 * MINUTE, last, 15)).toContain('campaigns');
  });
});

describe('erreurs de base passagères', () => {
  it('connexion perdue, base injoignable ou saturée = passager (503)', () => {
    for (const c of ['P1001', 'P1002', 'P1008', 'P1017', 'P2024']) expect(isTransientDbCode(c)).toBe(true);
  });
  it('les autres erreurs restent des erreurs définitives', () => {
    for (const c of ['P2002', 'P2025', 'P2021', 'P2022', undefined, null]) expect(isTransientDbCode(c as string | undefined)).toBe(false);
  });
});
