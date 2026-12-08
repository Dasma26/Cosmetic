'use client';

import {
  browserSupportsWebAuthn,
  browserSupportsWebAuthnAutofill,
  platformAuthenticatorIsAvailable,
  sendSignal,
  startAuthentication,
  startRegistration,
  WebAuthnAbortService,
  WebAuthnError,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';
import { api, ApiError } from './api';

/**
 * Clés d'accès (passkeys) : Face ID, Touch ID, empreinte ou code du téléphone à la place du mot de passe.
 * Le visage / l'empreinte restent sur l'appareil ; le site ne reçoit qu'une signature.
 */

export interface PasskeyInfo {
  id: string;
  name: string;
  backedUp: boolean;
  createdAt: string;
  lastUsedAt: string | null;
}

/** Le navigateur sait-il utiliser les passkeys ? */
export const passkeysSupported = () => typeof window !== 'undefined' && browserSupportsWebAuthn();

/** L'appareil a-t-il un capteur (Face ID, empreinte, Windows Hello…) ? */
export async function hasBiometrics(): Promise<boolean> {
  if (!passkeysSupported()) return false;
  return platformAuthenticatorIsAvailable().catch(() => false);
}

/** Les passkeys peuvent-elles être proposées directement dans le champ e-mail (remplissage automatique) ? */
export async function supportsAutofill(): Promise<boolean> {
  if (!passkeysSupported()) return false;
  return browserSupportsWebAuthnAutofill().catch(() => false);
}

/** Libellé adapté à l'appareil : « Face ID » sur iPhone, « Touch ID » sur Mac, « Empreinte » sur Android… */
export function biometricLabel(locale: 'fr' | 'en' | string = 'fr'): string {
  if (typeof navigator === 'undefined') return locale === 'en' ? 'Passkey' : "Clé d'accès";
  const ua = navigator.userAgent;
  if (/iPhone|iPad/i.test(ua)) return 'Face ID';
  if (/Macintosh/i.test(ua)) return 'Touch ID';
  if (/Android/i.test(ua)) return locale === 'en' ? 'Fingerprint' : 'Empreinte';
  if (/Windows/i.test(ua)) return 'Windows Hello';
  return locale === 'en' ? 'Passkey' : "Clé d'accès";
}

/** L'utilisatrice a fermé la fenêtre Face ID / empreinte : ce n'est pas une erreur à afficher */
export function isPasskeyCancel(e: unknown): boolean {
  if (e instanceof WebAuthnError) return e.code === 'ERROR_CEREMONY_ABORTED' || (e.cause as Error | undefined)?.name === 'NotAllowedError';
  const name = (e as { name?: string } | null)?.name;
  return name === 'NotAllowedError' || name === 'AbortError';
}

/** Message clair pour les erreurs du navigateur */
export function passkeyErrorMessage(e: unknown, t: (fr: string, en: string) => string): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof WebAuthnError) {
    if (e.code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED') return t('Cet appareil est déjà enregistré pour votre compte.', 'This device is already registered for your account.');
    if (e.code === 'ERROR_INVALID_DOMAIN' || e.code === 'ERROR_INVALID_RP_ID') return t("Les clés d'accès ne sont pas disponibles sur cette adresse du site.", 'Passkeys are not available on this site address.');
  }
  return t("L'opération n'a pas abouti. Réessayez ou utilisez votre mot de passe.", 'That did not work. Try again or use your password.');
}

/**
 * Connexion par passkey. Renvoie la réponse signée à transmettre à l'API.
 * `autofill` : les comptes enregistrés apparaissent dans les suggestions du champ e-mail (sans fenêtre).
 */
export async function getPasskeyAssertion(autofill = false) {
  const { options, challengeToken } = await api.post<{ options: PublicKeyCredentialRequestOptionsJSON; challengeToken: string }>('/auth/passkey/login/options');
  const response = await startAuthentication({ optionsJSON: options, useBrowserAutofill: autofill, verifyBrowserAutofillInput: false });
  return { response, challengeToken };
}

/** Annule une demande en attente (ex. l'attente dans le champ e-mail quand on clique sur un autre bouton) */
export const cancelPasskeyRequest = () => {
  try {
    WebAuthnAbortService.cancelCeremony();
  } catch {
    /* rien en attente */
  }
};

/**
 * La clé présentée n'existe plus côté serveur (supprimée depuis un autre appareil) :
 * on demande au téléphone de la retirer de ses suggestions (navigateurs récents uniquement).
 */
export function forgetUnknownCredential(e: unknown) {
  if (!(e instanceof ApiError)) return;
  const d = e.data as { unknownCredential?: boolean; credentialId?: string; rpId?: string } | undefined;
  if (d?.unknownCredential && d.credentialId && d.rpId) sendSignal({ signalName: 'unknownCredential', rpID: d.rpId, credentialID: d.credentialId }).catch(() => undefined);
}

/** Après la suppression d'une clé : le téléphone retire de ses suggestions celles qui ne sont plus valables */
export function signalAcceptedCredentials(userId: string, credentialIds: string[]) {
  if (typeof window === 'undefined') return;
  const host = location.hostname;
  const userID = btoa(String.fromCharCode(...new TextEncoder().encode(userId))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  sendSignal({ signalName: 'allAcceptedCredentials', rpID: host.startsWith('www.') ? host.slice(4) : host, userID, allAcceptedCredentialIDs: credentialIds }).catch(() => undefined);
}

/**
 * Création d'une passkey pour le compte connecté.
 * `auto` : création silencieuse juste après une connexion par mot de passe enregistré (iOS 18+, Chrome récent) ;
 * le navigateur refuse sans rien afficher si ce n'est pas possible.
 */
export async function createPasskey(opts: { name?: string; auto?: boolean } = {}): Promise<PasskeyInfo> {
  const { options, challengeToken } = await api.post<{ options: PublicKeyCredentialCreationOptionsJSON; challengeToken: string }>('/auth/passkey/register/options');
  const response = await startRegistration({ optionsJSON: options, useAutoRegister: opts.auto });
  return api.post<PasskeyInfo>('/auth/passkey/register', { challengeToken, response, name: opts.name });
}

// ─── Dernier compte utilisé sur cet appareil ────────────────────────────────

export interface RememberedLogin {
  email: string;
  firstName?: string | null;
  method: 'password' | 'google' | 'apple' | 'passkey';
  /** Une clé Face ID / empreinte existe pour ce compte sur cet appareil : bouton mis en avant */
  hasPasskey?: boolean;
  at: number;
}

const keyFor = (audience: 'customer' | 'admin') => (audience === 'admin' ? 'dasma-last-login-admin' : 'dasma-last-login');

/** Mémorise l'e-mail (jamais le mot de passe) pour pré-remplir la prochaine connexion */
export function rememberLogin(audience: 'customer' | 'admin', entry: Omit<RememberedLogin, 'at'>) {
  try {
    localStorage.setItem(keyFor(audience), JSON.stringify({ ...entry, at: Date.now() }));
  } catch {
    /* stockage indisponible (navigation privée) */
  }
}

export function readRememberedLogin(audience: 'customer' | 'admin'): RememberedLogin | null {
  try {
    const raw = localStorage.getItem(keyFor(audience));
    if (!raw) return null;
    const v = JSON.parse(raw) as RememberedLogin;
    // Oublié au bout d'un an sans connexion
    if (!v?.email || Date.now() - (v.at ?? 0) > 365 * 86_400_000) return null;
    return v;
  } catch {
    return null;
  }
}

export function forgetRememberedLogin(audience: 'customer' | 'admin') {
  try {
    localStorage.removeItem(keyFor(audience));
  } catch {
    /* rien */
  }
}

/** « Ne plus me proposer Face ID » (par compte, sur cet appareil) */
const NUDGE_KEY = 'dasma-passkey-nudge';
export function passkeyNudgeDismissed(userId: string): boolean {
  try {
    const v = JSON.parse(localStorage.getItem(NUDGE_KEY) ?? '{}') as Record<string, number>;
    return !!v[userId] && Date.now() - v[userId] < 60 * 86_400_000;
  } catch {
    return true;
  }
}
export function dismissPasskeyNudge(userId: string) {
  try {
    const v = JSON.parse(localStorage.getItem(NUDGE_KEY) ?? '{}') as Record<string, number>;
    v[userId] = Date.now();
    localStorage.setItem(NUDGE_KEY, JSON.stringify(v));
  } catch {
    /* rien */
  }
}
