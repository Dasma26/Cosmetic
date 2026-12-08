'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, getCartToken, onSessionChange, refreshOutcome, setAccessToken } from './api';
import { useI18n } from './i18n';
import { getPasskeyAssertion } from './passkey';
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
  /** Apple n'envoie le prénom / nom qu'à la première autorisation : on les transmet alors */
  loginWithApple: (idToken: string, name?: { firstName?: string; lastName?: string }) => Promise<LoginResult>;
  /** Face ID / empreinte. `autofill` : depuis les suggestions du champ e-mail */
  loginWithPasskey: (autofill?: boolean) => Promise<PublicUser>;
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

  // Session restée « en attente » parce que l'API était injoignable : on la reprend dès que possible
  const pendingRestore = useRef(false);
  const statusRef = useRef<Status>('loading');
  statusRef.current = status;

  // Restauration de la session au chargement (cookie httpOnly → nouveau jeton d'accès).
  // API injoignable (hébergement qui se réveille, réseau pas encore revenu) : on patiente au lieu de déconnecter.
  useEffect(() => {
    let alive = true;
    (async () => {
      for (let round = 0; round < 3 && alive; round++) {
        const o = await refreshOutcome();
        if (!alive) return;
        if (o.kind === 'ok') return applySession(o.payload);
        if (o.kind === 'rejected') return applySession(null);
      }
      // Toujours injoignable : affichage « invité » pour ne pas bloquer, reprise automatique au retour du réseau
      if (alive) {
        pendingRestore.current = true;
        applySession(null);
      }
    })();
    return () => {
      alive = false;
    };
  }, [applySession]);

  // Application installée (PWA) : au retour au premier plan après une pause, le jeton d'accès (15 min) a expiré
  // et les données sont anciennes. On renouvelle la session en douceur puis on rafraîchit l'écran affiché.
  useEffect(() => {
    let hiddenAt = 0;
    const resume = async (force = false) => {
      const away = hiddenAt ? Date.now() - hiddenAt : 0;
      if (!force && away < 4 * 60_000) return;
      hiddenAt = 0;
      if (statusRef.current === 'authenticated' || pendingRestore.current) {
        const o = await refreshOutcome();
        if (o.kind === 'ok') {
          pendingRestore.current = false;
          applySession(o.payload);
        } else if (o.kind === 'rejected') {
          pendingRestore.current = false;
          if (statusRef.current === 'authenticated') applySession(null);
        }
        // injoignable : on ne touche à rien, la prochaine requête réessaiera
      }
      qc.invalidateQueries();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') hiddenAt = Date.now();
      else void resume();
    };
    const onOnline = () => {
      if (pendingRestore.current) void resume(true);
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
    };
  }, [applySession, qc]);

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

  const loginWithApple = useCallback<AuthContext['loginWithApple']>(
    async (idToken, name) => {
      const res = await api.post<{ user?: PublicUser; accessToken?: string; twoFactorRequired?: boolean; challengeToken?: string }>('/auth/apple', { idToken, cartToken: getCartToken() ?? undefined, locale, ...name });
      if (res.twoFactorRequired && res.challengeToken) return { twoFactor: true, challengeToken: res.challengeToken };
      applySession({ user: res.user!, accessToken: res.accessToken! });
      return { user: res.user! };
    },
    [applySession, locale],
  );

  const loginWithPasskey = useCallback<AuthContext['loginWithPasskey']>(
    async (autofill = false) => {
      const { response, challengeToken } = await getPasskeyAssertion(autofill);
      const res = await api.post<AuthPayload>('/auth/passkey/login', { challengeToken, response, cartToken: getCartToken() ?? undefined });
      applySession(res);
      return res.user;
    },
    [applySession],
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
      loginWithApple,
      loginWithPasskey,
      verifyTwoFactor,
      register,
      logout,
      setUser: setUserState,
      reload,
    };
  }, [status, user, login, loginWithGoogle, loginWithApple, loginWithPasskey, verifyTwoFactor, register, logout, reload]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthContext {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useAuth doit être utilisé dans <AuthProvider>');
  return ctx;
}
