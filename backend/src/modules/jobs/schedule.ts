/**
 * Planification économe des tâches de fond.
 *
 * Avant : 8 tâches indépendantes (certaines chaque minute) interrogeaient la base en permanence. Neon (base
 * « serverless ») ne se mettait jamais en veille et facturait du calcul 24 h/24.
 * Maintenant : UN seul passage toutes les 15 minutes (réglable), qui lance ensemble les tâches dues, et
 * plus aucun accès à la base la nuit. La base peut ainsi s'endormir entre deux passages.
 */
export const MINUTE = 60_000;

/** Tâches exécutées à chaque passage (every = 0) ou moins souvent (every = minutes entre deux exécutions) */
export const TICK_JOBS: { name: string; every: number }[] = [
  { name: 'expire-orders', every: 0 },
  { name: 'expire-appointment-holds', every: 0 },
  { name: 'appointment-reminders', every: 0 },
  { name: 'campaigns', every: 0 },
  { name: 'appointment-review-requests', every: 60 },
  { name: 'abandoned-carts', every: 60 },
  { name: 'review-requests', every: 120 },
];

/** Anciennes planifications individuelles, supprimées de Redis au démarrage (sauf « cleanup », conservée) */
export const LEGACY_SCHEDULERS = ['expire-orders', 'expire-appointment-holds', 'appointment-reminders', 'abandoned-carts', 'campaigns', 'review-requests', 'appointment-review-requests'];

export const DEFAULT_TICK_MINUTES = 15;
export const DEFAULT_QUIET_HOURS = '22-7';
export const DEFAULT_TIMEZONE = 'Europe/Paris';

/** Intervalle entre deux passages, en minutes (JOBS_TICK_MINUTES, de 5 à 120) */
export function tickMinutes(raw?: string | null): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 5 ? Math.min(120, Math.round(n)) : DEFAULT_TICK_MINUTES;
}

/** « 22-7 » = pause de 22 h à 7 h ; « off » (ou vide « - ») = jamais de pause. Heures entières 0 à 24. */
export function parseQuietHours(raw?: string | null): { start: number; end: number } | null {
  const v = (raw ?? DEFAULT_QUIET_HOURS).trim().toLowerCase();
  if (!v || v === 'off' || v === 'none' || v === '-') return null;
  const m = /^(\d{1,2})\s*-\s*(\d{1,2})$/.exec(v);
  if (!m) return parseQuietHours(DEFAULT_QUIET_HOURS);
  const start = Number(m[1]);
  const end = Number(m[2]);
  if (start > 24 || end > 24 || start === end) return null;
  return { start, end };
}

/** Heure locale (0 à 23) dans le fuseau donné */
export function localHour(date: Date, timeZone: string): number {
  try {
    const h = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone }).format(date));
    return Number.isFinite(h) ? h % 24 : date.getUTCHours();
  } catch {
    return date.getUTCHours();
  }
}

export function inQuietHours(date: Date, timeZone: string, quiet: { start: number; end: number } | null): boolean {
  if (!quiet) return false;
  const h = localHour(date, timeZone);
  return quiet.start < quiet.end ? h >= quiet.start && h < quiet.end : h >= quiet.start || h < quiet.end;
}

/** Tâches à lancer à ce passage. Une tâche jamais exécutée (ou depuis le redémarrage) est toujours due. */
export function dueJobs(now: number, lastRun: ReadonlyMap<string, number>, tickMin: number): string[] {
  return TICK_JOBS.filter((j) => {
    const last = lastRun.get(j.name);
    if (last === undefined || j.every === 0) return true;
    // 1 minute de tolérance pour que 60 min planifiées ne deviennent pas 75 à cause du décalage entre passages
    return now - last >= j.every * MINUTE - Math.min(MINUTE, tickMin * MINUTE);
  }).map((j) => j.name);
}
