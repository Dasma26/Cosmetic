'use client';

import { useEffect } from 'react';

const KEY = 'dasma-chunk-reload';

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
    "Unexpected token '<'",
    "reading 'call'", // webpack : module introuvable après une mise à jour des fichiers
    "Cannot find module '\\./",
  ].join('|'),
  'i',
);

/** Erreur de chargement d'un fichier de l'application (déploiement en cours, réseau mobile coupé…) */
export const isChunkError = (e: unknown) => STALE_BUILD.test(String((e as { message?: string } | null)?.message ?? e ?? ''));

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

/**
 * Tentative de rétablissement pour une erreur inconnue : un seul rechargement complet
 * (récupère la dernière version de l'application). Jamais si le garde-fou ne peut pas être posé,
 * pour ne pas risquer une boucle de rechargements.
 */
export function tryRecover(): boolean {
  try {
    const last = Number(sessionStorage.getItem(KEY) ?? 0);
    if (Date.now() - last < 30_000) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

/**
 * Filet de sécurité : si un fichier de l'application ne se charge pas, la page se recharge d'elle-même
 * au lieu de rester « morte » (boutons sans effet) ; réveille aussi l'API gratuite au premier affichage.
 */
export function Resilience() {
  useEffect(() => {
    const onError = (ev: ErrorEvent) => { if (isChunkError(ev.error ?? ev.message)) reloadOnce(); };
    const onRejection = (ev: PromiseRejectionEvent) => { if (isChunkError(ev.reason)) reloadOnce(); };
    // Retour sur l'onglet après une longue pause : la page mise en cache peut être périmée
    let hiddenAt = 0;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > 30 * 60_000) { hiddenAt = 0; window.location.reload(); }
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    document.addEventListener('visibilitychange', onVisibility);
    fetch('/api/health', { cache: 'no-store' }).catch(() => undefined);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);
  return null;
}
