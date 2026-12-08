/**
 * Version déployée du site (jamais mise en cache) : l'application installée la compare à la sienne
 * au retour au premier plan pour se mettre à jour avant de planter sur des fichiers disparus.
 */
export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json(
    { build: process.env.NEXT_PUBLIC_BUILD_ID ?? null },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } },
  );
}
