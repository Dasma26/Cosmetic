'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import { useI18n } from './i18n';
import type { SiteConfig } from './types';

export type ThemePref = 'light' | 'dark' | 'system';
const STORAGE_KEY = 'dasma-theme';

/** Jeton de l'API → variable CSS */
const VAR_MAP: Record<string, string> = {
  background: '--c-canvas',
  surface: '--c-surface',
  softBackground: '--c-soft',
  text: '--c-ink',
  textSecondary: '--c-muted',
  primary: '--c-primary',
  primaryHover: '--c-primary-hover',
  onPrimary: '--c-on-primary',
  border: '--c-line',
  success: '--c-ok',
  warning: '--c-warn',
  error: '--c-bad',
};

interface ThemeContext {
  site: SiteConfig | undefined;
  pref: ThemePref;
  resolved: 'light' | 'dark';
  setPref: (pref: ThemePref) => void;
  adoptPref: (pref: string | null | undefined) => void;
  toggle: () => ThemePref;
}

const Ctx = createContext<ThemeContext | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { locale } = useI18n();
  const [pref, setPrefState] = useState<ThemePref>('light');
  const [systemDark, setSystemDark] = useState(false);
  const [hasStored, setHasStored] = useState(false);
  const [ready, setReady] = useState(false);

  const { data: site } = useQuery({
    queryKey: ['site-config', locale],
    queryFn: () => api.get<SiteConfig>('/site/config'),
    staleTime: 5 * 60_000,
    retry: 1,
  });

  // Préférence mémorisée sur l'appareil, sinon réglage de la boutique (clair par défaut)
  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
    if (stored === 'light' || stored === 'dark' || stored === 'system') {
      setPrefState(stored);
      setHasStored(true);
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemDark(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    setReady(true);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (!ready || hasStored || !site?.theme.defaultMode) return;
    setPrefState(site.theme.defaultMode);
  }, [ready, hasStored, site?.theme.defaultMode]);

  const resolved: 'light' | 'dark' = pref === 'system' ? (systemDark ? 'dark' : 'light') : pref;

  // Application des couleurs et du mode
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', resolved === 'dark');
    const tokens = site?.theme?.[resolved];
    if (tokens) {
      for (const [key, cssVar] of Object.entries(VAR_MAP)) {
        if (tokens[key]) root.style.setProperty(cssVar, tokens[key]);
      }
    }
    const r = site?.theme?.radius;
    if (r?.card != null) root.style.setProperty('--r-card', `${r.card}px`);
    if (r?.button != null) root.style.setProperty('--r-button', `${r.button}px`);
    if (r?.input != null) root.style.setProperty('--r-input', `${r.input}px`);
  }, [resolved, site]);

  // Nom de la boutique dans l'onglet
  useEffect(() => {
    if (site?.shop?.name && !document.title.includes(site.shop.name)) document.title = site.shop.name;
  }, [site?.shop?.name]);

  const setPref = useCallback((next: ThemePref) => {
    setPrefState(next);
    setHasStored(true);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* ignore */
    }
  }, []);

  const adoptPref = useCallback(
    (next: string | null | undefined) => {
      if (hasStored) return;
      if (next === 'light' || next === 'dark' || next === 'system') setPrefState(next);
    },
    [hasStored],
  );

  const toggle = useCallback((): ThemePref => {
    const next: ThemePref = resolved === 'dark' ? 'light' : 'dark';
    setPref(next);
    return next;
  }, [resolved, setPref]);

  const value = useMemo(() => ({ site, pref, resolved, setPref, adoptPref, toggle }), [site, pref, resolved, setPref, adoptPref, toggle]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTheme(): ThemeContext {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useTheme doit être utilisé dans <ThemeProvider>');
  return ctx;
}

export const useSite = () => useTheme().site;
