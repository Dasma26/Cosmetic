import type { Metadata } from 'next';
import { HomeView } from '@/components/site/home-view';
import { SiteShell } from '@/components/site/site-shell';
import { pageMetadata, resolvedDefaults } from '@/lib/seo';
import { L, fetchApi, getConfig, getServices } from '@/lib/seo-data';

export const revalidate = 300;

/** Titre et description de l'accueil : ceux de la page d'accueil de l'administration, sinon ceux générés à partir du salon */
export async function generateMetadata(): Promise<Metadata> {
  const [config, services, home] = await Promise.all([getConfig(), getServices(), fetchApi<{ seo?: { title?: unknown; description?: unknown } | null }>('/site/home')]);
  const d = resolvedDefaults(config, services);
  return pageMetadata({ title: L(home.data?.seo?.title) || d.title, description: L(home.data?.seo?.description) || d.description, path: '/', absoluteTitle: true });
}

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
