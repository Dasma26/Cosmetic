import { compressFormImages, splitFormByWeight } from './compress-image';
import type { AuthPayload } from './types';

/**
 * Client HTTP unique de l'application.
 *  - le jeton d'accès vit en mémoire (jamais dans localStorage) ;
 *  - le jeton de rafraîchissement est un cookie httpOnly géré par l'API (même origine grâce au proxy /api) ;
 *  - une seule requête de rafraîchissement à la fois : l'API révoque toutes les sessions si
 *    un même jeton est présenté deux fois.
 */

export class ApiError extends Error {
  status: number;
  data?: unknown;
  constructor(status: number, message: string, data?: unknown) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

const TENANT = process.env.NEXT_PUBLIC_TENANT ?? '';
const UPLOAD_URL = (process.env.NEXT_PUBLIC_UPLOAD_URL ?? '').replace(/\/$/, '');

let accessToken: string | null = null;
let currentLocale = 'fr';
let sessionListener: ((payload: AuthPayload | null) => void) | null = null;

const CART_KEY = 'dasma-cart';

/** Jeton du panier invité (conservé sur l'appareil, renvoyé dans X-Cart-Token) */
export function getCartToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(CART_KEY);
  } catch {
    return null;
  }
}
export function setCartToken(token: string | null) {
  if (typeof window === 'undefined') return;
  try {
    if (token) localStorage.setItem(CART_KEY, token);
    else localStorage.removeItem(CART_KEY);
  } catch {
    /* stockage indisponible */
  }
}

export const getAccessToken = () => accessToken;
export const setAccessToken = (token: string | null) => {
  accessToken = token;
};
export const setApiLocale = (locale: string) => {
  currentLocale = locale;
};
export const onSessionChange = (fn: ((payload: AuthPayload | null) => void) | null) => {
  sessionListener = fn;
};

function baseHeaders(json = true): Record<string, string> {
  const h: Record<string, string> = { 'X-Locale': currentLocale };
  if (TENANT) h['X-Tenant'] = TENANT;
  if (json) h['Content-Type'] = 'application/json';
  if (accessToken) h.Authorization = `Bearer ${accessToken}`;
  const cart = getCartToken();
  if (cart) h['X-Cart-Token'] = cart;
  return h;
}

/**
 * Résultat d'un renouvellement de session :
 *  - ok          : nouveau jeton d'accès ;
 *  - rejected    : l'API refuse (cookie absent, expiré, révoqué) → vraie déconnexion ;
 *  - unavailable : API injoignable (réveil de l'hébergement, réseau du téléphone pas encore revenu après une
 *                  mise en veille, trop de requêtes…) → on garde la session, on réessaiera plus tard.
 * Distinguer les deux derniers cas évite de déconnecter l'application installée à chaque retour au premier plan.
 */
export type RefreshOutcome = { kind: 'ok'; payload: AuthPayload } | { kind: 'rejected' } | { kind: 'unavailable' };

let refreshing: Promise<RefreshOutcome> | null = null;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Attend le retour du réseau (au plus `ms`) : inutile de frapper l'API pendant que le téléphone se reconnecte */
function waitOnline(ms: number): Promise<void> {
  if (typeof navigator === 'undefined' || navigator.onLine !== false) return sleep(ms);
  return new Promise((resolve) => {
    const done = () => {
      window.removeEventListener('online', done);
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(done, ms);
    window.addEventListener('online', done, { once: true });
  });
}

/** Renouvelle la session à partir du cookie. Appels simultanés = une seule requête (l'API refuse un jeton présenté deux fois). */
export function refreshOutcome(): Promise<RefreshOutcome> {
  if (!refreshing) {
    refreshing = (async (): Promise<RefreshOutcome> => {
      const waits = [1000, 2500, 5000, 8000];
      for (let attempt = 0; ; attempt++) {
        try {
          const headers = baseHeaders();
          delete headers.Authorization;
          const res = await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include', headers, body: '{}', cache: 'no-store' });
          if (res.ok) {
            const data = (await res.json()) as AuthPayload;
            accessToken = data.accessToken;
            return { kind: 'ok', payload: data };
          }
          // 401/403/400 : refus définitif. 408, 429 et 5xx : passagers (API qui se réveille, limite de débit…)
          if (res.status < 500 && res.status !== 408 && res.status !== 429) {
            accessToken = null;
            return { kind: 'rejected' };
          }
        } catch {
          /* réseau indisponible : on réessaie */
        }
        if (attempt >= waits.length) return { kind: 'unavailable' };
        await waitOnline(waits[attempt]);
      }
    })().finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}

/** Compatibilité : la session renouvelée, ou null (refusée ou API injoignable) */
export async function refreshSession(): Promise<AuthPayload | null> {
  const o = await refreshOutcome();
  return o.kind === 'ok' ? o.payload : null;
}

export function qs(params?: Record<string, unknown>): string {
  if (!params) return '';
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '' || v === false) continue;
    if (Array.isArray(v)) {
      if (v.length) sp.set(k, v.join(','));
    } else sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

function extractMessage(data: unknown, fallback: string): string {
  if (data && typeof data === 'object') {
    const m = (data as { message?: unknown }).message;
    if (Array.isArray(m)) return m.join(' · ');
    if (typeof m === 'string') return m;
  }
  return fallback;
}

interface Options {
  body?: unknown;
  form?: FormData;
  query?: Record<string, unknown>;
  signal?: AbortSignal;
}

const SIGN_IN_PATHS = /^\/auth\/(login|refresh|google|apple|2fa\/verify|passkey\/login)/;

async function exec(method: string, path: string, opts: Options, retry: boolean): Promise<Response> {
  const isForm = !!opts.form;
  const base = isForm && UPLOAD_URL ? UPLOAD_URL : '/api';
  const headers = baseHeaders(!isForm);
  const send = () =>
    fetch(`${base}${path}${qs(opts.query)}`, {
      method,
      headers,
      credentials: 'include',
      signal: opts.signal,
      body: isForm ? opts.form : opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  // Serveur qui se réveille (hébergement gratuit) ou coupure réseau mobile : les lectures sont retentées quelques secondes
  let res: Response | undefined;
  const waits = method === 'GET' ? [1500, 3000, 6000] : [];
  for (let attempt = 0; ; attempt++) {
    try {
      res = await send();
      if (![502, 503, 504].includes(res.status) || attempt >= waits.length) break;
    } catch (e) {
      if (opts.signal?.aborted || attempt >= waits.length) throw e;
    }
    await new Promise((r) => setTimeout(r, waits[attempt]));
  }
  if (!res) throw new Error('Réponse indisponible');
  // Un 401 d'une route de CONNEXION (mot de passe, code, Google, Apple, passkey) est un refus d'identifiants, pas une session expirée
  if (res.status === 401 && retry && !SIGN_IN_PATHS.test(path)) {
    const outcome = await refreshOutcome();
    if (outcome.kind === 'ok') {
      sessionListener?.(outcome.payload);
      return exec(method, path, opts, false);
    }
    // Déconnexion seulement si l'API refuse vraiment la session ; injoignable → l'erreur s'affiche et on réessaiera
    if (outcome.kind === 'rejected') sessionListener?.(null);
  }
  return res;
}

async function parse<T>(res: Response): Promise<T> {
  const text = await res.text();
  let data: unknown = undefined;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!res.ok) {
    throw new ApiError(res.status, extractMessage(data, res.statusText || 'Une erreur est survenue'), data);
  }
  return data as T;
}

async function call<T>(method: string, path: string, opts: Options = {}): Promise<T> {
  const res = await exec(method, path, opts, true);
  return parse<T>(res);
}

export const api = {
  get: <T>(path: string, query?: Record<string, unknown>, signal?: AbortSignal) => call<T>('GET', path, { query, signal }),
  post: <T>(path: string, body?: unknown) => call<T>('POST', path, { body: body ?? {} }),
  put: <T>(path: string, body?: unknown) => call<T>('PUT', path, { body: body ?? {} }),
  patch: <T>(path: string, body?: unknown) => call<T>('PATCH', path, { body: body ?? {} }),
  del: <T>(path: string, query?: Record<string, unknown>) => call<T>('DELETE', path, { query }),
  /**
   * Envoi de fichiers : photos réduites côté navigateur, puis réparties en requêtes de moins de 4 Mo.
   * Quand plusieurs requêtes sont nécessaires, les réponses (listes) sont fusionnées dans l'ordre ;
   * `onProgress(faites, total)` permet d'afficher « Envoi 2/3 ».
   */
  upload: async <T>(path: string, form: FormData, opts?: { onProgress?: (done: number, total: number) => void }): Promise<T> => {
    const groups = splitFormByWeight(await compressFormImages(form));
    if (groups.length === 1) return call<T>('POST', path, { form: groups[0] });
    const merged: unknown[] = [];
    for (let i = 0; i < groups.length; i++) {
      opts?.onProgress?.(i, groups.length);
      const res = await call<unknown>('POST', path, { form: groups[i] });
      if (Array.isArray(res)) merged.push(...res);
      else merged.push(res);
    }
    opts?.onProgress?.(groups.length, groups.length);
    return merged as T;
  },
};

/** Télécharge un fichier protégé (facture PDF, export…) avec le jeton d'accès. */
export async function downloadFile(path: string, filename: string, query?: Record<string, unknown>) {
  const res = await exec('GET', path, { query }, true);
  if (!res.ok) {
    let data: unknown;
    try {
      data = await res.json();
    } catch {
      /* corps non JSON */
    }
    throw new ApiError(res.status, extractMessage(data, 'Téléchargement impossible'), data);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Ouvre un PDF (facture, bon de préparation) dans un nouvel onglet. */
export async function openFile(path: string) {
  const win = window.open('', '_blank');
  const res = await exec('GET', path, {}, true);
  if (!res.ok) {
    win?.close();
    throw new ApiError(res.status, 'Document indisponible');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  if (win) win.location.href = url;
  else window.location.href = url;
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function errorMessage(e: unknown, fallback = 'Une erreur est survenue'): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error) return e.message;
  return fallback;
}
