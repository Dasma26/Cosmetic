/** @type {import('next').NextConfig} */
const API_URL = (process.env.API_URL || 'http://localhost:4000').replace(/\/$/, '');

// Identifiant de version : change à chaque déploiement Vercel. Une application installée (PWA) restée ouverte
// plusieurs jours le compare à celui du serveur pour se mettre à jour au bon moment, au lieu de planter
// en demandant des fichiers qui n'existent plus.
const BUILD_ID = process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID || String(Date.now());

const nextConfig = {
  reactStrictMode: true,
  env: { NEXT_PUBLIC_BUILD_ID: BUILD_ID },
  poweredByHeader: false,
  images: { unoptimized: true },
  // Le navigateur parle toujours à /api/* (même origine) : le cookie httpOnly de rafraîchissement
  // reste donc un cookie « first-party » et aucun réglage CORS n'est nécessaire.
  // En-têtes de sécurité sur toutes les pages : pas d'affichage du site dans un cadre d'un autre site
  // (vol de clics sur l'admin), pas de devinette de type de fichier, adresse d'origine discrète,
  // caméra / micro / géolocalisation désactivés (le paiement Stripe garde l'accès à « payment »).
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'" },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(self "https://js.stripe.com")' },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
        ],
      },
      // L'administration et l'espace client ne doivent jamais apparaître dans Google
      { source: '/admin/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] },
      { source: '/compte/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] },
    ];
  },
  // L'ancien domaine renvoie (301, définitif) vers le site officiel en gardant le chemin : la réputation de
  // truehairbydasma.fr (fiches Reservio, annuaires…) passe à la nouvelle adresse. Ne s'applique que si ce domaine
  // est ajouté au projet Vercel (Settings → Domains).
  // « www » n'est volontairement PAS géré ici : la redirection www ↔ domaine nu se règle dans Vercel (Domains).
  // La coder aussi ici crée une boucle infinie (ERR_TOO_MANY_REDIRECTS) dès que Vercel redirige dans l'autre sens.
  async redirects() {
    const target = (process.env.NEXT_PUBLIC_SITE_URL || 'https://lessoinsdasma.fr').replace(/\/$/, '');
    const primary = new URL(target).host.replace(/^www\./, '');
    const old = ['truehairbydasma.fr', 'www.truehairbydasma.fr'];
    return old.filter((h) => h.replace(/^www\./, '') !== primary).map((host) => ({ source: '/:path*', has: [{ type: 'host', value: host }], destination: `${target}/:path*`, permanent: true }));
  },
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${API_URL}/:path*` }];
  },
};

export default nextConfig;
