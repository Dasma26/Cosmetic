'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTheme } from './theme';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type PwaOs = 'ios' | 'android' | 'desktop';
export type PwaBrowser = 'safari' | 'chrome' | 'firefox' | 'samsung' | 'edge' | 'opera' | 'other';
export interface PwaEnv {
  os: PwaOs;
  browser: PwaBrowser;
  /** Navigateur intégré à une appli (Facebook, Instagram, TikTok…) : l'installation y est impossible */
  inApp: boolean;
}

/**
 * Comment installer sur cet appareil :
 *  native    — le navigateur propose l'installation en un clic (Chrome, Edge, Samsung Internet…)
 *  ios       — iPhone / iPad : « Partager › Sur l'écran d'accueil »
 *  manual    — pas de proposition automatique (Firefox, Opera, Safari Mac…) : étapes guidées
 *  inapp     — navigateur intégré à une appli : il faut d'abord ouvrir le site dans le vrai navigateur
 *  installed — l'application est déjà installée / ouverte en application
 *  none      — rien à proposer (ordinateur sans prise en charge)
 */
export type PwaMode = 'native' | 'ios' | 'manual' | 'inapp' | 'installed' | 'none';

interface PwaContext {
  /** Le navigateur propose l'installation en un clic (Chrome, Edge, Android…) */
  canInstall: boolean;
  /** iPhone / iPad : l'installation passe par « Sur l'écran d'accueil » */
  isIOS: boolean;
  /** L'application tourne déjà installée */
  installed: boolean;
  /** Il est pertinent de proposer l'installation (jamais si déjà installée) */
  installable: boolean;
  /** Appareil et navigateur de la visiteuse (null avant l'affichage dans le navigateur) */
  env: PwaEnv | null;
  mode: PwaMode;
  /** Installation en un clic si possible ; sinon 'guide' : afficher les étapes adaptées à l'appareil */
  install: () => Promise<'accepted' | 'dismissed' | 'guide'>;
  /** Mémorise « plus tard » (quelques jours) */
  snooze: (days?: number) => void;
  snoozed: boolean;
}

const Ctx = createContext<PwaContext | null>(null);
const SNOOZE_KEY = 'dasma-install-snooze';
const SNOOZE_DAYS_KEY = 'dasma-install-snooze-days';
const INSTALLED_KEY = 'dasma-installed';
const DEFAULT_SNOOZE_DAYS = 4;
const INSTALLED_MEMORY_MS = 120 * 24 * 3600 * 1000;

declare global {
  interface Window {
    /** Proposition d'installation interceptée très tôt par le script du <head> (avant que React ne soit prêt) */
    __dasmaBip?: Event | null;
  }
}

/** Reconnaît le système et le navigateur (fonction pure : testable) */
export function detectEnv(ua: string, maxTouchPoints = 0): PwaEnv {
  const ios = /iPhone|iPad|iPod/i.test(ua) || (ua.includes('Macintosh') && maxTouchPoints > 1);
  const android = /Android/i.test(ua);
  const inApp = /FBAN|FBAV|FB_IAB|Instagram|Line\/|MicroMessenger|TikTok|musical_ly|BytedanceWebview|Snapchat|Twitter|LinkedInApp|Pinterest|; wv\)/i.test(ua);
  let browser: PwaBrowser = 'other';
  if (/SamsungBrowser/i.test(ua)) browser = 'samsung';
  else if (/EdgA|EdgiOS|Edg\//i.test(ua)) browser = 'edge';
  else if (/OPR\/|OPiOS|Opera/i.test(ua)) browser = 'opera';
  else if (/Firefox|FxiOS/i.test(ua)) browser = 'firefox';
  else if (/Chrome|CriOS|Chromium/i.test(ua)) browser = 'chrome';
  else if (/Safari/i.test(ua)) browser = 'safari';
  return { os: ios ? 'ios' : android ? 'android' : 'desktop', browser, inApp };
}

export function installMode(env: PwaEnv | null, opts: { installed: boolean; canPrompt: boolean }): PwaMode {
  if (opts.installed) return 'installed';
  if (opts.canPrompt) return 'native';
  if (!env) return 'none';
  if (env.inApp) return 'inapp';
  if (env.os === 'ios') return 'ios';
  if (env.os === 'android') return 'manual';
  if (env.browser === 'safari') return 'manual'; // Safari sur Mac : « Partager › Ajouter au Dock »
  return 'none';
}

const detectStandalone = () => typeof window !== 'undefined' && (window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);

export function PwaProvider({ children }: { children: ReactNode }) {
  const { site } = useTheme();
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [env, setEnv] = useState<PwaEnv | null>(null);
  const [snoozed, setSnoozed] = useState(true); // masqué tant qu'on ne sait pas (évite un clignotement)

  useEffect(() => {
    const standalone = detectStandalone();
    let remembered = false;
    try {
      if (standalone) localStorage.setItem(INSTALLED_KEY, String(Date.now()));
      remembered = Date.now() - Number(localStorage.getItem(INSTALLED_KEY) ?? 0) < INSTALLED_MEMORY_MS;
    } catch {
      /* stockage indisponible : on se fie à l'affichage */
    }
    setInstalled(standalone || remembered);
    setEnv(detectEnv(navigator.userAgent, navigator.maxTouchPoints));
    try {
      const at = Number(localStorage.getItem(SNOOZE_KEY) ?? 0);
      const days = Number(localStorage.getItem(SNOOZE_DAYS_KEY) ?? DEFAULT_SNOOZE_DAYS);
      setSnoozed(Date.now() - at < days * 24 * 3600 * 1000);
    } catch {
      setSnoozed(false);
    }
    // La proposition d'installation peut arriver avant que React soit prêt : le script du <head> l'a gardée de côté
    if (window.__dasmaBip) setDeferred(window.__dasmaBip as BeforeInstallPromptEvent);
    const onPrompt = (e: Event) => {
      e.preventDefault();
      window.__dasmaBip = e;
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      try {
        localStorage.setItem(INSTALLED_KEY, String(Date.now()));
      } catch {
        /* ignore */
      }
      window.__dasmaBip = null;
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

  const snooze = useCallback((days: number = DEFAULT_SNOOZE_DAYS) => {
    setSnoozed(true);
    try {
      localStorage.setItem(SNOOZE_KEY, String(Date.now()));
      localStorage.setItem(SNOOZE_DAYS_KEY, String(days));
    } catch {
      /* ignore */
    }
  }, []);

  const install = useCallback<PwaContext['install']>(async () => {
    if (deferred) {
      try {
        await deferred.prompt();
        const { outcome } = await deferred.userChoice;
        window.__dasmaBip = null;
        setDeferred(null);
        // Refus : on laisse tranquille une semaine (le navigateur limite lui-même les nouvelles propositions)
        if (outcome === 'dismissed') snooze(7);
        return outcome;
      } catch {
        // Proposition déjà utilisée ou expirée : on bascule sur les étapes manuelles
        window.__dasmaBip = null;
        setDeferred(null);
      }
    }
    return 'guide';
  }, [deferred, snooze]);

  const mode = installMode(env, { installed, canPrompt: !!deferred });
  const value = useMemo<PwaContext>(
    () => ({ canInstall: !!deferred, isIOS: env?.os === 'ios', installed, installable: !installed && ['native', 'ios', 'manual', 'inapp'].includes(mode), env, mode, install, snooze, snoozed }),
    [deferred, env, installed, mode, install, snooze, snoozed],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePwa(): PwaContext {
  const v = useContext(Ctx);
  if (!v) throw new Error('usePwa doit être utilisé dans <PwaProvider>');
  return v;
}
