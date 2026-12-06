'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, getCartToken, onSessionChange, refreshSession, setAccessToken } from './api';
import { useI18n } from './i18n';
import { useTheme } from './theme';
import { ADMIN_ROLES, type AuthPayload, type Permission, type PublicUser } from './types';

type Status = 'loading' | 'authenticated' | 'anonymous';

export interface RegisterInput {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  civility?: string;
  phone?: string;
  marketingConsent?: boolean;
}

type LoginResult = { user: PublicUser } | { twoFactor: true; challengeToken: string };

interface AuthContext {
  status: Status;
  user: PublicUser | null;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  can: (permission: Permission) => boolean;
  login: (email: string, password: string) => Promise<LoginResult>;
  loginWithGoogle: (idToken: string) => Promise<LoginResult>;
  verifyTwoFactor: (challengeToken: string, code: string) => Promise<PublicUser>;
  register: (input: RegisterInput) => Promise<PublicUser>;
  logout: () => Promise<void>;
  setUser: (user: PublicUser) => void;
  reload: () => Promise<void>;
}

const Ctx = createContext<AuthContext | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<PublicUser | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const qc = useQueryClient();
  const { adoptLocale, locale } = useI18n();
  const { adoptPref } = useTheme();

  const applySession = useCallback(
    (payload: AuthPayload | null) => {
      if (payload) {
        setAccessToken(payload.accessToken);
        setUserState(payload.user);
        setStatus('authenticated');
        adoptLocale(payload.user.locale);
        adoptPref(payload.user.theme);
      } else {
        setAccessToken(null);
        setUserState(null);
        setStatus('anonymous');
      }
    },
    [adoptLocale, adoptPref],
  );

  // Restauration de la session au chargement (cookie httpOnly → nouveau jeton d'accès)
  useEffect(() => {
    let alive = true;
    refreshSession().then((payload) => {
      if (alive) applySession(payload);
    });
    return () => {
      alive = false;
    };
  }, [applySession]);

  // Si un rafraîchissement automatique échoue en cours de route, on déconnecte proprement
  useEffect(() => {
    onSessionChange((payload) => {
      if (payload) {
        setUserState(payload.user);
        setStatus('authenticated');
      } else {
        setUserState(null);
        setStatus('anonymous');
      }
    });
    return () => onSessionChange(null);
  }, []);

  const login = useCallback<AuthContext['login']>(
    async (email, password) => {
      const res = await api.post<{ user?: PublicUser; accessToken?: string; twoFactorRequired?: boolean; challengeToken?: string }>('/auth/login', { email, password, cartToken: getCartToken() ?? undefined });
      if (res.twoFactorRequired && res.challengeToken) return { twoFactor: true, challengeToken: res.challengeToken };
      applySession({ user: res.user!, accessToken: res.accessToken! });
      return { user: res.user! };
    },
    [applySession],
  );

  const loginWithGoogle = useCallback<AuthContext['loginWithGoogle']>(
    async (idToken) => {
      const res = await api.post<{ user?: PublicUser; accessToken?: string; twoFactorRequired?: boolean; challengeToken?: string }>('/auth/google', { idToken, cartToken: getCartToken() ?? undefined, locale });
      if (res.twoFactorRequired && res.challengeToken) return { twoFactor: true, challengeToken: res.challengeToken };
      applySession({ user: res.user!, accessToken: res.accessToken! });
      return { user: res.user! };
    },
    [applySession, locale],
  );

  const verifyTwoFactor = useCallback<AuthContext['verifyTwoFactor']>(
    async (challengeToken, code) => {
      const res = await api.post<AuthPayload>('/auth/2fa/verify', { challengeToken, code });
      applySession(res);
      return res.user;
    },
    [applySession],
  );

  const register = useCallback<AuthContext['register']>(
    async (input) => {
      const res = await api.post<AuthPayload>('/auth/register', { ...input, locale, cartToken: getCartToken() ?? undefined });
      applySession(res);
      return res.user;
    },
    [applySession, locale],
  );

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout', {});
    } catch {
      /* la session locale est supprimée quoi qu'il arrive */
    }
    applySession(null);
    qc.clear();
  }, [applySession, qc]);

  const reload = useCallback(async () => {
    try {
      const me = await api.get<PublicUser>('/auth/me');
      setUserState(me);
    } catch {
      /* géré par le client API */
    }
  }, []);

  const value = useMemo<AuthContext>(() => {
    const role = user?.role;
    const isAdmin = !!role && ADMIN_ROLES.includes(role);
    return {
      status,
      user,
      isAdmin,
      isSuperAdmin: role === 'SUPER_ADMIN',
      can: (permission) => !!user && (role === 'SUPER_ADMIN' || role === 'ADMIN' || (role === 'STAFF' && user.permissions.includes(permission))),
      login,
      loginWithGoogle,
      verifyTwoFactor,
      register,
      logout,
      setUser: setUserState,
      reload,
    };
  }, [status, user, login, loginWithGoogle, verifyTwoFactor, register, logout, reload]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthContext {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useAuth doit être utilisé dans <AuthProvider>');
  return ctx;
}
