'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useI18n } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';
import { cx } from '@/lib/format';

interface AppleSignInResult {
  authorization: { id_token: string; code: string; state?: string };
  user?: { email?: string; name?: { firstName?: string; lastName?: string } };
}
interface AppleIdAuth {
  init: (cfg: { clientId: string; scope: string; redirectURI: string; state?: string; usePopup: boolean }) => void;
  signIn: () => Promise<AppleSignInResult>;
}
declare global {
  interface Window {
    AppleID?: { auth: AppleIdAuth };
  }
}

let loader: Promise<void> | null = null;
function loadAppleJs(locale: string): Promise<void> {
  if (window.AppleID?.auth) return Promise.resolve();
  const lang = locale === 'en' ? 'en_US' : 'fr_FR';
  loader ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = `https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/${lang}/appleid.auth.js`;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      loader = null;
      reject(new Error('apple'));
    };
    document.head.appendChild(s);
  });
  return loader;
}

export function AppleLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 384 512" aria-hidden className={className} fill="currentColor">
      <path d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z" />
    </svg>
  );
}

/**
 * « Continuer avec Apple » (Sign in with Apple JS, fenêtre surgissante).
 * Masqué tant que la boutique n'a pas de Services ID Apple (variable APPLE_CLIENT_ID côté API).
 */
export function AppleButton({ onToken, onError, disabled, compact }: { onToken: (idToken: string, name?: { firstName?: string; lastName?: string }) => void | Promise<void>; onError?: (message: string) => void; disabled?: boolean; compact?: boolean }) {
  const { site, resolved } = useTheme();
  const { locale, t } = useI18n();
  const [busy, setBusy] = useState(false);
  const clientId = site?.appleClientId;
  if (!clientId) return null;

  const run = async () => {
    setBusy(true);
    try {
      await loadAppleJs(locale);
      if (!window.AppleID) throw new Error('apple');
      // L'adresse de retour doit être déclarée telle quelle dans le Services ID (Apple Developer)
      window.AppleID.auth.init({ clientId, scope: 'name email', redirectURI: `${location.origin}/connexion`, usePopup: true });
      const res = await window.AppleID.auth.signIn();
      await onToken(res.authorization.id_token, res.user?.name);
    } catch (e) {
      const code = (e as { error?: string } | null)?.error;
      // Fenêtre fermée par l'utilisatrice : rien à signaler
      if (code !== 'popup_closed_by_user' && code !== 'user_cancelled_authorize') onError?.(t('Connexion Apple indisponible pour le moment. Réessayez.', 'Apple sign-in is unavailable right now. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const dark = resolved === 'dark';
  return (
    <button
      type="button"
      onClick={run}
      disabled={disabled || busy}
      aria-label={t('Continuer avec Apple', 'Continue with Apple')}
      className={cx(
        'flex h-11 w-full items-center justify-center gap-2.5 rounded-full text-[0.95rem] font-medium transition active:scale-[0.98] disabled:opacity-60',
        dark ? 'bg-white text-black hover:bg-white/90' : 'bg-black text-white hover:bg-black/85',
      )}
    >
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <AppleLogo className="h-[18px] w-[18px] -translate-y-px" />}
      {!compact && t('Continuer avec Apple', 'Continue with Apple')}
    </button>
  );
}
