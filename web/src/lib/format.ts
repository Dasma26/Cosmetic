import clsx, { type ClassValue } from 'clsx';
import type { Localized } from './types';

export const cx = (...args: ClassValue[]) => clsx(args);

export function money(cents: number | null | undefined, currency = 'EUR', locale = 'fr'): string {
  const v = (cents ?? 0) / 100;
  try {
    return new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR', { style: 'currency', currency }).format(v);
  } catch {
    return `${v.toFixed(2)} ${currency}`;
  }
}

export function formatDate(value: string | Date | null | undefined, locale = 'fr', opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' }): string {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', opts).format(d);
}

export const formatDateTime = (value: string | Date | null | undefined, locale = 'fr') =>
  formatDate(value, locale, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export const formatTime = (value: string | Date | null | undefined, locale = 'fr') => formatDate(value, locale, { hour: '2-digit', minute: '2-digit' });

export function relativeTime(value: string | Date, locale = 'fr'): string {
  const d = typeof value === 'string' ? new Date(value) : value;
  const diff = (d.getTime() - Date.now()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(locale === 'en' ? 'en' : 'fr', { numeric: 'auto' });
  const abs = Math.abs(diff);
  if (abs < 60) return rtf.format(Math.round(diff), 'second');
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  if (abs < 86400 * 30) return rtf.format(Math.round(diff / 86400), 'day');
  return formatDate(d, locale);
}

/** Valeur localisée { fr, en } → texte dans la langue demandée (repli : langue par défaut, puis première valeur). */
export function pick(value: Localized | string | null | undefined, locale = 'fr', fallbackLocale = 'fr'): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  return value[locale] || value[fallbackLocale] || Object.values(value).find(Boolean) || '';
}

export function initials(first?: string | null, last?: string | null, email?: string): string {
  const a = (first ?? '').trim()[0];
  const b = (last ?? '').trim()[0];
  return ((a ?? '') + (b ?? '')).toUpperCase() || (email ?? '?')[0].toUpperCase();
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** "12,5" / "12.50" → 1250 centimes */
export function toCents(input: string | number): number {
  const n = typeof input === 'number' ? input : parseFloat(input.replace(',', '.'));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

export const fromCents = (cents: number | null | undefined): string => (cents == null ? '' : (cents / 100).toFixed(2).replace(/\.00$/, ''));

export function fullName(u: { firstName?: string | null; lastName?: string | null; email?: string }): string {
  return `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim() || u.email || '';
}

export function isoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
