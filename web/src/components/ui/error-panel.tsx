'use client';

import { startTransition, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Copy, RefreshCw, RotateCcw } from 'lucide-react';
import { isChunkError, reloadOnce, reportClientError } from '@/components/resilience';

/**
 * Page d'erreur affichée à la place d'un écran « mort ».
 * - Version périmée de l'application (fichier introuvable) : un seul rechargement automatique.
 * - Toute autre erreur : panneau immédiat, sans rechargement surprise (rien n'est perdu),
 *   « Réessayer » relance la page sans recharger le navigateur, détails copiables pour le support.
 * Chaque erreur est signalée à l'API pour retrouver sa cause.
 */
export function ErrorPanel({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const router = useRouter();
  const chunk = isChunkError(error);
  const [recovering, setRecovering] = useState(chunk);
  const [copied, setCopied] = useState(false);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    console.error(error);
    reportClientError(error, chunk ? 'chunk' : 'boundary', error?.digest);
    if (chunk && !reloadOnce()) setRecovering(false);
  }, [error, chunk]);

  const fr = typeof navigator === 'undefined' || !navigator.language.startsWith('en');
  const details = [error?.message || String(error), error?.digest ? `digest: ${error.digest}` : '', typeof location !== 'undefined' ? `page: ${location.pathname}` : '', `heure: ${new Date().toLocaleString()}`]
    .filter(Boolean)
    .join('\n');

  const retry = () => {
    setRetrying(true);
    // Données serveur rafraîchies puis nouvelle tentative d'affichage, sans recharger le navigateur
    startTransition(() => {
      router.refresh();
      reset();
    });
    setTimeout(() => setRetrying(false), 1200);
  };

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
      <p className="text-sm text-muted">{fr ? 'Cette partie de la page n’a pas pu s’afficher. Vos données ne sont pas perdues : réessayez, cela suffit le plus souvent.' : 'This part of the page could not be displayed. Your data is safe: try again, it usually works.'}</p>
      <div className="flex flex-wrap justify-center gap-3">
        <button type="button" className="btn btn-primary" onClick={retry} disabled={retrying}>
          <RotateCcw className={retrying ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} />
          {fr ? 'Réessayer' : 'Try again'}
        </button>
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
