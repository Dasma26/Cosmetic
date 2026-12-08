'use client';

import { useEffect } from 'react';

const KEY = 'dasma-chunk-reload';
const LOG_KEY = 'dasma-error-log';

/**
 * Erreur typique d'une version périmée de l'application dans le navigateur :
 * déploiement Vercel en cours, fichiers remplacés pendant que `next dev` tourne, réseau mobile coupé…
 * (Chrome, Firefox, Safari, webpack et Turbopack n'emploient pas les mêmes messages.)
 */
const STALE_BUILD = new RegExp(
  [
    'ChunkLoadError',
    'Loading (?:CSS )?chunk [\\w-]+ failed',
    'Failed to load chunk',
    'Failed to fetch dynamically imported module',
    'error loading dynamically imported module',
    'Importing a module script failed',
    'Failed to fetch RSC payload',
    "reading 'call'", // webpack : module introuvable après une mise à jour des fichiers
    "Cannot find module '\\./",
  ].join('|'),
  'i',
);

const messageOf = (e: unknown) => String((e as { message?: string } | null)?.message ?? e ?? '');

/** Erreur de chargement d'un fichier de l'application (déploiement en cours, réseau mobile coupé…) */
export const isChunkError = (e: unknown) => STALE_BUILD.test(messageOf(e));

/** Recharge la page une seule fois (garde-fou de 30 s contre les boucles) */
export function reloadOnce(): boolean {
  try {
    const last = Number(sessionStorage.getItem(KEY) ?? 0);
    if (Date.now() - last < 30_000) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    /* stockage indisponible : on recharge quand même */
  }
  window.location.reload();
  return true;
}

export interface ClientErrorEntry {
  at: string;
  kind: string;
  message: string;
  page: string;
  digest?: string;
}

let lastSent = { message: '', at: 0 };

/**
 * Journal des erreurs du navigateur :
 *  - les 20 dernières sont gardées sur l'appareil (clé « dasma-error-log ») ;
 *  - chacune est signalée à l'API (journaux de l'hébergeur, filtre « ClientError ») pour trouver la vraie cause.
 * Jamais bloquant, jamais deux fois la même erreur en 15 s.
 */
export function reportClientError(error: unknown, kind = 'error', digest?: string) {
  if (typeof window === 'undefined') return;
  const message = messageOf(error).slice(0, 600) || 'Erreur inconnue';
  const entry: ClientErrorEntry = { at: new Date().toISOString(), kind, message, page: location.pathname + location.search, digest };
  try {
    const list = JSON.parse(localStorage.getItem(LOG_KEY) ?? '[]') as ClientErrorEntry[];
    localStorage.setItem(LOG_KEY, JSON.stringify([entry, ...list].slice(0, 20)));
  } catch {
    /* stockage indisponible */
  }
  if (message === lastSent.message && Date.now() - lastSent.at < 15_000) return;
  lastSent = { message, at: Date.now() };
  const stack = String((error as { stack?: string } | null)?.stack ?? '').slice(0, 1500) || undefined;
  const body = JSON.stringify({ message, page: entry.page.slice(0, 300), digest, kind, stack, build: process.env.NEXT_PUBLIC_BUILD_ID });
  try {
    const blob = new Blob([body], { type: 'application/json' });
    if (!navigator.sendBeacon?.('/api/health/client-error', blob)) throw new Error('beacon');
  } catch {
    fetch('/api/health/client-error', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => undefined);
  }
}

/** Dernières erreurs enregistrées sur cet appareil (pour le support) */
export function readClientErrors(): ClientErrorEntry[] {
  try {
    return JSON.parse(localStorage.getItem(LOG_KEY) ?? '[]') as ClientErrorEntry[];
  } catch {
    return [];
  }
}

/** Erreur provenant d'une extension du navigateur ou d'un script tiers : on l'ignore */
const isForeign = (ev: ErrorEvent) => !!ev.filename && !ev.filename.startsWith(location.origin);

/**
 * Filet de sécurité :
 *  - un fichier de l'application ne se charge pas (version périmée) → un seul rechargement automatique ;
 *  - toute autre erreur est seulement journalisée (plus de rechargement « surprise » en pleine saisie) ;
 *  - réveille l'API gratuite au premier affichage.
 */
export function Resilience() {
  useEffect(() => {
    const onError = (ev: ErrorEvent) => {
      if (isForeign(ev)) return;
      const err = ev.error ?? ev.message;
      if (isChunkError(err)) {
        reportClientError(err, 'chunk');
        reloadOnce();
      } else if (ev.message && ev.message !== 'Script error.') reportClientError(err, 'uncaught');
    };
    const onRejection = (ev: PromiseRejectionEvent) => {
      if (isChunkError(ev.reason)) {
        reportClientError(ev.reason, 'chunk');
        reloadOnce();
      }
      // Les requêtes API refusées (ApiError) sont déjà affichées à l'écran : inutile de les remonter
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    fetch('/api/health', { cache: 'no-store' }).catch(() => undefined);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);
  return null;
}
