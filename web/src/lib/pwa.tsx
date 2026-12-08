'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTheme } from './theme';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface PwaContext {
  /** Le navigateur propose l'installation en un clic (Chrome, Edge, Android…) */
  canInstall: boolean;
  /** iPhone / iPad : l'installation passe par « Sur l'écran d'accueil » */
  isIOS: boolean;
  /** L'application tourne déjà installée */
  installed: boolean;
  /** Il est pertinent de proposer l'installation (jamais si déjà installée) */
  installable: boolean;
  install: () => Promise<'accepted' | 'dismissed' | 'ios' | 'unavailable'>;
  /** Mémorise « plus tard » pendant 14 jours */
  snooze: () => void;
  snoozed: boolean;
}

const Ctx = createContext<PwaContext | null>(null);
const SNOOZE_KEY = 'dasma-install-snooze';
const SNOOZE_MS = 14 * 24 * 3600 * 1000;

const detectStandalone = () => typeof window !== 'undefined' && (window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
const detectIOS = () => {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/i.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
};

export function PwaProvider({ children }: { children: ReactNode }) {
  const { site } = useTheme();
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [snoozed, setSnoozed] = useState(true); // masqué tant qu'on ne sait pas (évite un clignotement)

  useEffect(() => {
    setInstalled(detectStandalone());
    setIsIOS(detectIOS());
    try {
      const at = Number(localStorage.getItem(SNOOZE_KEY) ?? 0);
      setSnoozed(Date.now() - at < SNOOZE_MS);
    } catch {
      setSnoozed(false);
    }
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  // Service worker : hors ligne + mise à jour silencieuse (production uniquement, pour ne pas gêner le développement)
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || location.hostname.endsWith('.localhost');
    if (process.env.NODE_ENV !== 'production' || local) {
      // Un service worker resté d'un ancien `next start` servirait de vieux fichiers à `next dev` : on le retire
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .then(() => ('caches' in window ? caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))) : undefined))
        .catch(() => undefined);
      return;
    }
    // updateViaCache « none » : le navigateur revérifie toujours sw.js (pas de vieille version gardée en cache HTTP)
    const register = () => navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => undefined);
    if (document.readyState === 'complete') void register();
    else window.addEventListener('load', register, { once: true });
  }, []);

  // Pastille de l'icône : remise à zéro à l'ouverture du site public (l'administration la remet à jour elle-même)
  useEffect(() => {
    const nav = navigator as Navigator & { clearAppBadge?: () => Promise<void> };
    const clear = () => {
      if (document.visibilityState === 'visible' && !location.pathname.startsWith('/admin')) nav.clearAppBadge?.().catch(() => undefined);
    };
    clear();
    document.addEventListener('visibilitychange', clear);
    return () => document.removeEventListener('visibilitychange', clear);
  }, []);

  // Barre d'état du téléphone aux couleurs de la boutique
  useEffect(() => {
    const color = site?.theme?.light?.primary;
    if (!color) return;
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', color));
  }, [site]);

  const install = useCallback<PwaContext['install']>(async () => {
    if (deferred) {
      await deferred.prompt();
      const { outcome } = await deferred.userChoice;
      setDeferred(null);
      return outcome;
    }
    return isIOS ? 'ios' : 'unavailable';
  }, [deferred, isIOS]);

  const snooze = useCallback(() => {
    setSnoozed(true);
    try {
      localStorage.setItem(SNOOZE_KEY, String(Date.now()));
    } catch {
      /* ignore */
    }
  }, []);

  const value = useMemo<PwaContext>(() => ({ canInstall: !!deferred, isIOS, installed, installable: !installed && (!!deferred || isIOS), install, snooze, snoozed }), [deferred, isIOS, installed, install, snooze, snoozed]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePwa(): PwaContext {
  const v = useContext(Ctx);
  if (!v) throw new Error('usePwa doit être utilisé dans <PwaProvider>');
  return v;
}
