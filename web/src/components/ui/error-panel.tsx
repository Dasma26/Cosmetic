'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, RefreshCw } from 'lucide-react';
import { isChunkError, reloadOnce, tryRecover } from '@/components/resilience';

/**
 * Page d'erreur affichée à la place d'un écran « mort ».
 * 1. Se rétablit seule : un rechargement complet (dernière version de l'application) avant tout affichage.
 * 2. Si l'erreur persiste : boutons Réessayer / Recharger + détails techniques copiables (pour le support).
 */
export function ErrorPanel({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const [recovering, setRecovering] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    console.error(error);
    const reloading = isChunkError(error) ? reloadOnce() : tryRecover();
    if (!reloading) setRecovering(false);
  }, [error]);

  const fr = typeof navigator === 'undefined' || !navigator.language.startsWith('en');
  const details = [error?.message || String(error), error?.digest ? `digest: ${error.digest}` : '', typeof location !== 'undefined' ? `page: ${location.pathname}` : '']
    .filter(Boolean)
    .join('\n');

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(details);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* presse-papiers indisponible */
    }
  };

  if (recovering) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 px-6 py-16 text-center" aria-live="polite">
        <RefreshCw className="h-6 w-6 animate-spin text-primary" />
        <p className="text-sm text-muted">{fr ? 'Mise à jour de la page…' : 'Updating the page…'}</p>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-[50vh] max-w-md flex-col items-center justify-center gap-4 px-6 py-16 text-center">
      <span className="grid h-14 w-14 place-items-center rounded-full bg-primary/10 text-primary"><RefreshCw className="h-6 w-6" /></span>
      <h1 className="font-heading text-2xl font-semibold">{fr ? 'Petit contretemps' : 'Something went wrong'}</h1>
      <p className="text-sm text-muted">{fr ? 'Cette page ne s’est pas chargée correctement (connexion instable ou mise à jour en cours). Vos données ne sont pas perdues.' : 'This page did not load properly (unstable connection or an update in progress). Your data is safe.'}</p>
      <div className="flex flex-wrap justify-center gap-3">
        <button type="button" className="btn btn-primary" onClick={() => reset()}>{fr ? 'Réessayer' : 'Try again'}</button>
        <button type="button" className="btn btn-outline" onClick={() => window.location.reload()}>{fr ? 'Recharger la page' : 'Reload the page'}</button>
      </div>
      <details className="w-full rounded-2xl border border-line bg-soft/40 px-4 py-2 text-left text-xs text-muted">
        <summary className="cursor-pointer select-none py-1 font-medium">{fr ? 'Détails techniques' : 'Technical details'}</summary>
        <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words font-mono text-[0.7rem] leading-relaxed">{details}</pre>
        <button type="button" onClick={copy} className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1 text-[0.7rem] font-medium transition hover:border-primary hover:text-primary">
          {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
          {copied ? (fr ? 'Copié' : 'Copied') : fr ? 'Copier' : 'Copy'}
        </button>
      </details>
    </div>
  );
}
