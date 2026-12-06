/** Calculs de dates dans le fuseau horaire de la boutique (indépendant de celui du navigateur). */

export interface Ymd {
  y: number;
  m: number;
  d: number;
}
export interface Zoned extends Ymd {
  h: number;
  mi: number;
  /** 1 = lundi … 7 = dimanche */
  weekday: number;
}

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function formatter(tz: string): Intl.DateTimeFormat {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short' });
    fmtCache.set(tz, f);
  }
  return f;
}
const WEEKDAYS: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

export function zoned(date: Date | string, tz: string): Zoned {
  const parts = formatter(tz).formatToParts(typeof date === 'string' ? new Date(date) : date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '0';
  return { y: Number(get('year')), m: Number(get('month')), d: Number(get('day')), h: Number(get('hour')), mi: Number(get('minute')), weekday: WEEKDAYS[get('weekday')] ?? 1 };
}

/** Heure locale de la boutique → instant UTC */
export function zonedToDate(y: number, m: number, d: number, h: number, mi: number, tz: string): Date {
  const guess = Date.UTC(y, m - 1, d, h, mi);
  const z = zoned(new Date(guess), tz);
  const asUtc = Date.UTC(z.y, z.m - 1, z.d, z.h, z.mi);
  return new Date(guess - (asUtc - guess));
}

export const ymdKey = ({ y, m, d }: Ymd) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
export const addDays = ({ y, m, d }: Ymd, n: number): Ymd => {
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
};
export const weekdayOf = ({ y, m, d }: Ymd): number => ((new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7) + 1;
export const mondayOf = (ymd: Ymd): Ymd => addDays(ymd, -(weekdayOf(ymd) - 1));
export const todayIn = (tz: string): Ymd => {
  const z = zoned(new Date(), tz);
  return { y: z.y, m: z.m, d: z.d };
};
export const sameDay = (a: Ymd, b: Ymd) => a.y === b.y && a.m === b.m && a.d === b.d;
/** Libellé de jour dans la langue demandée, sans dépendre du fuseau du navigateur */
export const dayLabel = (ymd: Ymd, locale: string, opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric' }) => new Intl.DateTimeFormat(locale, { ...opts, timeZone: 'UTC' }).format(new Date(Date.UTC(ymd.y, ymd.m - 1, ymd.d, 12)));
