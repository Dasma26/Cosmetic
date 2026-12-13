import { createHash, randomBytes } from 'crypto';
import slugifyLib from 'slugify';
import type { Prisma, PrismaClient } from '@prisma/client';
import type { Localized } from '../types';

// ─── Langues ────────────────────────────────────────────────────────────────

/** Retourne la traduction demandée, avec repli sur le français puis sur la première valeur. */
export function t(value: unknown, locale = 'fr', fallback = 'fr'): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  const v = value as Localized;
  return v[locale] || v[fallback] || Object.values(v).find(Boolean) || '';
}

/** Langues manquantes d'un champ localisé (pour signaler les traductions à compléter dans l'admin). */
export function missingLocales(value: unknown, locales: string[]): string[] {
  const v = (value ?? {}) as Localized;
  return locales.filter((l) => !v[l] || !String(v[l]).trim());
}

// ─── Texte & identifiants ───────────────────────────────────────────────────

export function slugify(input: string): string {
  return slugifyLib(input, { lower: true, strict: true, locale: 'fr', trim: true }).slice(0, 80);
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

// ─── Argent ─────────────────────────────────────────────────────────────────

export function formatMoney(cents: number, currency = 'EUR', locale = 'fr'): string {
  return new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR', { style: 'currency', currency }).format(cents / 100);
}

/** Montant pour les PDF : les polices intégrées ignorent l'espace fine des milliers (elle s'imprimait « / ») */
export function formatMoneyPdf(cents: number, currency = 'EUR', locale = 'fr'): string {
  return formatMoney(cents, currency, locale).replace(/\u202f/g, '\u00a0');
}

// ─── Fusion profonde (paramètres JSON) ──────────────────────────────────────

export function deepMerge<T extends Record<string, any>>(base: T, patch: Record<string, any>): T {
  const out: Record<string, any> = { ...(base ?? {}) };
  for (const [k, v] of Object.entries(patch ?? {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) {
      out[k] = deepMerge(out[k], v);
    } else {
      out[k] = v;
    }
  }
  return out as T;
}

// ─── Numérotation séquentielle par boutique (commandes, factures, RDV) ──────

type Tx = Prisma.TransactionClient | PrismaClient;

/** Incrément atomique : DSM-2026-000123, F-2026-000045… */
export async function nextNumber(tx: Tx, tenantId: string, key: string, prefix: string, pad = 6): Promise<string> {
  const year = new Date().getFullYear();
  const counterKey = `${key}-${year}`;
  const counter = await tx.counter.upsert({
    where: { tenantId_key: { tenantId, key: counterKey } },
    create: { tenantId, key: counterKey, value: 1 },
    update: { value: { increment: 1 } },
  });
  return `${prefix}-${year}-${String(counter.value).padStart(pad, '0')}`;
}

// ─── Pagination ─────────────────────────────────────────────────────────────

export function paginate(page = 1, pageSize = 24) {
  const size = Math.min(Math.max(Number(pageSize) || 24, 1), 100);
  const p = Math.max(Number(page) || 1, 1);
  return { skip: (p - 1) * size, take: size, page: p, pageSize: size };
}

export function paged<T>(items: T[], total: number, page: number, pageSize: number) {
  return { items, total, page, pageSize, pageCount: Math.ceil(total / pageSize) };
}

// ─── CSV ────────────────────────────────────────────────────────────────────

export function toCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return '';
  const headers = Object.keys(rows[0]);
  const esc = (v: unknown) => {
    const s = v == null ? '' : v instanceof Date ? v.toISOString() : String(v);
    return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  // BOM UTF-8 + séparateur « ; » : ouverture directe dans Excel FR
  return '﻿' + [headers.join(';'), ...rows.map((r) => headers.map((h) => esc(r[h])).join(';'))].join('\n');
}
