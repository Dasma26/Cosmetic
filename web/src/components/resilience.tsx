'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { RefreshCw, Sparkles, X } from 'lucide-react';

const KEY = 'dasma-chunk-reload';
const LOG_KEY = 'dasma-error-log';
const BUILD = process.env.NEXT_PUBLIC_BUILD_ID ?? '';
/** Au-delà de cette absence, une nouvelle version est installée d'elle-même au retour (si rien n'est en cours de saisie) */
const AUTO_UPDATE_AFTER = 15 * 60_000;
/** Pas plus d'une vérification de version par minute */
const CHECK_EVERY = 60_000;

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

/** Application installée sur l'écran d'accueil (PWA) plutôt qu'ouverte dans un onglet */
export const isStandalone = () => {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
};

/**
 * Journal des erreurs du navigateur :
 *  - les 20 dernières sont gardées sur l'appareil (clé « dasma-error-log ») ;
 *  - chacune est signalée à l'API (journaux de l'hébergeur, filtre « ClientError ») pour trouver la vraie cause,
 *    avec la version du site et le mode (« pwa » ou « web ») pour distinguer l'application installée du navigateur.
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
  const build = `${BUILD.slice(0, 12) || 'inconnu'}·${isStandalone() ? 'pwa' : 'web'}`;
  const body = JSON.stringify({ message, page: entry.page.slice(0, 300), digest, kind, stack, build });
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

/** Version actuellement en ligne (null si le réseau ne répond pas : on ne conclut rien) */
async function fetchLiveBuild(): Promise<string | null> {
  try {
    const res = await fetch(`/version?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as { build?: string | null };
    return data.build || null;
  } catch {
    return null;
  }
}

/** Une saisie est-elle en cours ? (champ actif ou fenêtre ouverte) : on ne recharge jamais sous les doigts de l'utilisatrice */
function isBusy() {
  const el = document.activeElement as HTMLElement | null;
  if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))) return true;
  return !!document.querySelector('[role="dialog"], [aria-modal="true"], dialog[open]');
}

/**
 * Filet de sécurité :
 *  - un fichier de l'application ne se charge pas (version périmée) → un seul rechargement automatique ;
 *  - toute autre erreur est seulement journalisée (plus de rechargement « surprise » en pleine saisie) ;
 *  - au retour au premier plan, compare la version installée à celle en ligne :
 *      · absence longue et rien en cours → mise à jour immédiate et invisible ;
 *      · sinon → bandeau « Nouvelle version », et mise à jour au prochain changement de page ;
 *  - redemande au service worker de vérifier sa propre mise à jour ;
 *  - réveille l'API gratuite au premier affichage et à chaque retour.
 */
export function Resilience() {
  const pathname = usePathname();
  const [stale, setStale] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const staleRef = useRef(false);
  const firstPath = useRef(pathname);

  const update = useCallback(() => {
    staleRef.current = false;
    navigator.serviceWorker
      ?.getRegistration()
      .then((reg) => reg?.update())
      .catch(() => undefined)
      .finally(() => window.location.reload());
  }, []);

  // Erreurs globales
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

  // Version : vérifiée au retour au premier plan, au retour du réseau et toutes les 30 min si l'écran reste ouvert
  useEffect(() => {
    if (!BUILD || process.env.NODE_ENV !== 'production') return;
    let hiddenAt = 0;
    let lastCheck = 0;

    const check = async (awayMs: number) => {
      if (Date.now() - lastCheck < CHECK_EVERY) return;
      lastCheck = Date.now();
      const live = await fetchLiveBuild();
      if (!live || live === BUILD) return;
      if (awayMs >= AUTO_UPDATE_AFTER && !isBusy()) {
        update();
        return;
      }
      staleRef.current = true;
      setStale(true);
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        return;
      }
      const away = hiddenAt ? Date.now() - hiddenAt : 0;
      hiddenAt = 0;
      fetch('/api/health', { cache: 'no-store' }).catch(() => undefined); // réveille l'API pendant que l'écran se redessine
      navigator.serviceWorker?.getRegistration().then((reg) => reg?.update()).catch(() => undefined);
      void check(away);
    };
    const onOnline = () => void check(0);
    // iOS : une application rouverte depuis le sélecteur d'apps déclenche « pageshow » (persisted) et pas toujours visibilitychange
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) void check(AUTO_UPDATE_AFTER);
    };
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void check(0);
    }, 30 * 60_000);

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('pageshow', onPageShow);
      window.clearInterval(timer);
    };
  }, [update]);

  // Version périmée + changement de page : on recharge à ce moment-là (rien n'est perdu, on quitte l'écran)
  useEffect(() => {
    if (pathname === firstPath.current) return;
    firstPath.current = pathname;
    if (staleRef.current) {
      staleRef.current = false;
      window.location.reload();
    }
  }, [pathname]);

  return (
    <AnimatePresence>
      {stale && !dismissed && (
        <motion.div
          initial={{ y: -80, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -80, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 380, damping: 30 }}
          className="pointer-events-none fixed inset-x-0 top-0 z-[110] flex justify-center px-3"
          style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}
          role="status"
          aria-live="polite"
        >
          <div className="card pointer-events-auto flex w-full max-w-md items-center gap-3 p-2.5 pl-3.5 shadow-xl">
            <motion.span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary"
              animate={{ rotate: [0, 12, -12, 0], scale: [1, 1.08, 1] }}
              transition={{ duration: 1.6, repeat: Infinity, repeatDelay: 2.4 }}
            >
              <Sparkles className="h-4 w-4" />
            </motion.span>
            <p className="min-w-0 flex-1 text-sm leading-snug">
              <span className="font-medium">Nouvelle version disponible</span>
              <span className="block text-xs text-muted">Mettez à jour pour profiter des dernières corrections.</span>
            </p>
            <button type="button" onClick={update} className="btn btn-primary btn-sm shrink-0">
              <RefreshCw className="h-4 w-4" />
              <span className="hidden min-[380px]:inline">Mettre à jour</span>
            </button>
            <button type="button" onClick={() => setDismissed(true)} className="shrink-0 p-1 text-muted hover:text-ink" aria-label="Plus tard">
              <X className="h-4 w-4" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
