import { HomeView } from '@/components/site/home-view';
import { SiteShell } from '@/components/site/site-shell';

/**
 * Accueil public (blocs composés dans Contenu › Pages).
 * Volontairement placé à la racine de `app/` (et non dans le groupe `(site)`) : Next.js 15 + Vercel
 * ne génèrent pas toujours le manifeste client d'une page `/` située dans un groupe de routes.
 */
export default function HomePage() {
  return (
    <SiteShell>
      <HomeView />
    </SiteShell>
  );
}
