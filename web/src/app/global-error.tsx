'use client';

import { useEffect, useState } from 'react';
import { isChunkError, reloadOnce, reportClientError } from '@/components/resilience';

/** Dernier filet (erreur dans la mise en page racine) : rechargement automatique si version périmée, sinon écran minimal avec les détails. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const chunk = isChunkError(error);
  const [recovering, setRecovering] = useState(chunk);
  useEffect(() => {
    console.error(error);
    reportClientError(error, chunk ? 'chunk' : 'global', error?.digest);
    // Rechargement automatique uniquement pour une version périmée de l'application
    if (chunk && !reloadOnce()) setRecovering(false);
  }, [error, chunk]);
  const details = [error?.message || String(error), error?.digest ? `digest: ${error.digest}` : ''].filter(Boolean).join('\n');
  return (
    <html lang="fr">
      <body style={{ fontFamily: 'system-ui, sans-serif', display: 'grid', placeItems: 'center', minHeight: '100vh', margin: 0, textAlign: 'center', padding: 24 }}>
        {recovering ? (
          <p style={{ color: '#666' }}>Mise à jour de la page…</p>
        ) : (
          <div style={{ maxWidth: 420 }}>
            <h1 style={{ fontSize: 24 }}>Petit contretemps</h1>
            <p style={{ color: '#666' }}>La page ne s’est pas chargée correctement. Vos données ne sont pas perdues.</p>
            <button onClick={() => reset()} style={{ padding: '10px 20px', borderRadius: 999, border: 0, background: '#905C5D', color: '#fff', marginRight: 8 }}>Réessayer</button>
            <button onClick={() => window.location.reload()} style={{ padding: '10px 20px', borderRadius: 999, border: '1px solid #905C5D', background: 'transparent', color: '#905C5D' }}>Recharger</button>
            <details style={{ marginTop: 20, textAlign: 'left', fontSize: 12, color: '#666' }}>
              <summary style={{ cursor: 'pointer' }}>Détails techniques</summary>
              <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{details}</pre>
            </details>
          </div>
        )}
      </body>
    </html>
  );
}
