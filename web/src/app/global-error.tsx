'use client';

import { useEffect } from 'react';
import { isChunkError, reloadOnce } from '@/components/resilience';

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { if (isChunkError(error)) reloadOnce(); }, [error]);
  return (
    <html lang="fr">
      <body style={{ fontFamily: 'system-ui, sans-serif', display: 'grid', placeItems: 'center', minHeight: '100vh', margin: 0, textAlign: 'center', padding: 24 }}>
        <div>
          <h1 style={{ fontSize: 24 }}>Petit contretemps</h1>
          <p style={{ color: '#666' }}>La page ne s’est pas chargée correctement. Vos données ne sont pas perdues.</p>
          <button onClick={() => reset()} style={{ padding: '10px 20px', borderRadius: 999, border: 0, background: '#905C5D', color: '#fff', marginRight: 8 }}>Réessayer</button>
          <button onClick={() => window.location.reload()} style={{ padding: '10px 20px', borderRadius: 999, border: '1px solid #905C5D', background: 'transparent', color: '#905C5D' }}>Recharger</button>
        </div>
      </body>
    </html>
  );
}
