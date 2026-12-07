'use client';

import { useEffect } from 'react';
import { RefreshCw } from 'lucide-react';
import { isChunkError, reloadOnce } from '@/components/resilience';

/** Page d'erreur affichée à la place d'un écran « mort » : se rétablit seule, sinon propose de réessayer */
export function ErrorPanel({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    if (isChunkError(error)) reloadOnce();
    else console.error(error);
  }, [error]);
  const fr = typeof navigator === 'undefined' || !navigator.language.startsWith('en');
  return (
    <div className="mx-auto flex min-h-[50vh] max-w-md flex-col items-center justify-center gap-4 px-6 py-16 text-center">
      <span className="grid h-14 w-14 place-items-center rounded-full bg-primary/10 text-primary"><RefreshCw className="h-6 w-6" /></span>
      <h1 className="font-heading text-2xl font-semibold">{fr ? 'Petit contretemps' : 'Something went wrong'}</h1>
      <p className="text-sm text-muted">{fr ? 'Cette page ne s’est pas chargée correctement (connexion instable ou mise à jour en cours). Vos données ne sont pas perdues.' : 'This page did not load properly (unstable connection or an update in progress). Your data is safe.'}</p>
      <div className="flex flex-wrap justify-center gap-3">
        <button type="button" className="btn btn-primary" onClick={() => reset()}>{fr ? 'Réessayer' : 'Try again'}</button>
        <button type="button" className="btn btn-outline" onClick={() => window.location.reload()}>{fr ? 'Recharger la page' : 'Reload the page'}</button>
      </div>
    </div>
  );
}
