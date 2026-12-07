'use client';

import { useEffect } from 'react';

const KEY = 'dasma-chunk-reload';

/** Erreur de chargement d'un fichier de l'application (déploiement en cours, réseau mobile coupé…) */
export const isChunkError = (e: unknown) =>
  /ChunkLoadError|Loading chunk [\w-]+ failed|Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Failed to load chunk/i.test(
    String((e as { message?: string } | null)?.message ?? e ?? ''),
  );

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
