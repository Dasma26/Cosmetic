import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Hors ligne', robots: { index: false, follow: false } };

/** Page affichée par le service worker quand l'appareil n'a plus de connexion. Sans JavaScript : elle doit marcher hors ligne. */
export default function OfflinePage() {
  return (
    <main className="grid min-h-dvh place-items-center bg-canvas px-6 text-center">
      <div className="max-w-md">
        <div className="mx-auto mb-6 grid h-20 w-20 place-items-center rounded-full bg-primary/12 text-primary">
          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M2 8.8a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 20h.01M3 3l18 18" />
          </svg>
        </div>
        <h1 className="font-heading text-3xl font-semibold">Vous êtes hors ligne</h1>
        <p className="mt-3 text-muted">Vérifiez votre connexion internet puis réessayez. Vos informations sont conservées.</p>
        <p className="mt-6 text-sm text-muted">You are offline. Check your connection and try again.</p>
        <a href="/" className="btn btn-primary mt-8 inline-flex">Réessayer · Retry</a>
      </div>
    </main>
  );
}
