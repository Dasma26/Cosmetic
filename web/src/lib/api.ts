import { compressFormImages } from './compress-image';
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

let refreshing: Promise<AuthPayload | null> | null = null;

/** Restaure ou renouvelle la session à partir du cookie. Appels simultanés = une seule requête. */
export function refreshSession(): Promise<AuthPayload | null> {
  if (!refreshing) {
    refreshing = (async () => {
      try {
        const headers = baseHeaders();
        delete headers.Authorization;
        const res = await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include', headers, body: '{}' });
        if (!res.ok) {
          accessToken = null;
          return null;
        }
        const data = (await res.json()) as AuthPayload;
        accessToken = data.accessToken;
        return data;
      } catch {
        return null;
      }
    })().finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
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
  if (res.status === 401 && retry && !path.startsWith('/auth/login') && !path.startsWith('/auth/refresh')) {
    const session = await refreshSession();
    sessionListener?.(session);
    if (session) return exec(method, path, opts, false);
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
  upload: async <T>(path: string, form: FormData) => call<T>('POST', path, { form: await compressFormImages(form) }),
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
