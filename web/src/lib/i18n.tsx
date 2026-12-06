'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { setApiLocale } from './api';
import { formatDate, formatDateTime, formatTime, money as fmtMoney, pick } from './format';
import type { Localized } from './types';

export const UI_LOCALES = ['fr', 'en'] as const;
const STORAGE_KEY = 'dasma-locale';

interface I18nContext {
  locale: string;
  setLocale: (locale: string) => void;
  /** Adopte la langue du profil si la personne n'a encore rien choisi sur cet appareil */
  adoptLocale: (locale: string | null | undefined) => void;
  /** Texte d'interface : t('Bonjour', 'Hello') */
  t: (fr: string, en: string) => string;
  /** Valeur localisée { fr, en } de l'API */
  L: (value: Localized | string | null | undefined) => string;
  money: (cents: number | null | undefined, currency?: string) => string;
  date: (value: string | Date | null | undefined, opts?: Intl.DateTimeFormatOptions) => string;
  dateTime: (value: string | Date | null | undefined) => string;
  time: (value: string | Date | null | undefined) => string;
}

const Ctx = createContext<I18nContext | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<string>('fr');

  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(STORAGE_KEY);
    } catch {
      /* stockage indisponible */
    }
    const initial = stored && (UI_LOCALES as readonly string[]).includes(stored) ? stored : navigator.language?.toLowerCase().startsWith('en') ? 'en' : 'fr';
    setLocaleState(initial);
  }, []);

  useEffect(() => {
    setApiLocale(locale);
    document.documentElement.lang = locale;
  }, [locale]);

  const setLocale = useCallback((l: string) => {
    if (!(UI_LOCALES as readonly string[]).includes(l)) return;
    setLocaleState(l);
    try {
      localStorage.setItem(STORAGE_KEY, l);
    } catch {
      /* ignore */
    }
  }, []);

  const adoptLocale = useCallback((l: string | null | undefined) => {
    if (!l || !(UI_LOCALES as readonly string[]).includes(l)) return;
    try {
      if (localStorage.getItem(STORAGE_KEY)) return;
    } catch {
      /* ignore */
    }
    setLocaleState(l);
  }, []);

  const value = useMemo<I18nContext>(
    () => ({
      locale,
      setLocale,
      adoptLocale,
      t: (fr, en) => (locale === 'en' ? en : fr),
      L: (v) => pick(v, locale),
      money: (cents, currency = 'EUR') => fmtMoney(cents, currency, locale),
      date: (v, opts) => formatDate(v, locale, opts),
      dateTime: (v) => formatDateTime(v, locale),
      time: (v) => formatTime(v, locale),
    }),
    [locale, setLocale, adoptLocale],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18nContext {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useI18n doit être utilisé dans <I18nProvider>');
  return ctx;
}
