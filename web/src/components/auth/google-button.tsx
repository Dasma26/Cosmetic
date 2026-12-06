'use client';

import { useEffect, useRef, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';

interface GoogleId {
  initialize: (cfg: { client_id: string; callback: (r: { credential: string }) => void; ux_mode?: string; auto_select?: boolean; use_fedcm_for_prompt?: boolean }) => void;
  renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

const SRC = 'https://accounts.google.com/gsi/client';
let loader: Promise<void> | null = null;
function loadGsi(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  loader ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = SRC;
    s.async = true;
    s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => {
      loader = null;
      reject(new Error('gsi'));
    };
    document.head.appendChild(s);
  });
  return loader;
}

/** Bouton « Continuer avec Google » (Google Identity Services). Masqué si la boutique n'a pas d'identifiant Google. */
export function GoogleButton({ onToken, disabled, text = 'continue_with' }: { onToken: (idToken: string) => void | Promise<void>; disabled?: boolean; text?: 'continue_with' | 'signin_with' | 'signup_with' }) {
  const { site, resolved } = useTheme();
  const { locale, t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const cb = useRef(onToken);
  cb.current = onToken;
  const [failed, setFailed] = useState(false);
  const clientId = site?.googleClientId;

  useEffect(() => {
    if (!clientId || !box.current) return;
    let cancelled = false;
    loadGsi()
      .then(() => {
        if (cancelled || !box.current || !window.google) return;
        window.google.accounts.id.initialize({ client_id: clientId, callback: (r) => cb.current(r.credential) });
        box.current.innerHTML = '';
        window.google.accounts.id.renderButton(box.current, {
          type: 'standard',
          theme: resolved === 'dark' ? 'filled_black' : 'outline',
          size: 'large',
          shape: 'pill',
          text,
          logo_alignment: 'left',
          locale,
          width: Math.min(400, Math.max(220, box.current.clientWidth || 320)),
        });
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [clientId, resolved, locale, text]);

  if (!clientId || failed) return failed ? <p className="text-center text-xs text-muted">{t('Connexion Google indisponible.', 'Google sign-in unavailable.')}</p> : null;
  return (
    <div className="space-y-4" aria-disabled={disabled}>
      <div className="flex items-center gap-3 text-xs uppercase tracking-wider text-muted">
        <span className="h-px flex-1 bg-line" />
        {t('ou', 'or')}
        <span className="h-px flex-1 bg-line" />
      </div>
      <div ref={box} className={`flex min-h-11 justify-center ${disabled ? 'pointer-events-none opacity-60' : ''}`} />
    </div>
  );
}
