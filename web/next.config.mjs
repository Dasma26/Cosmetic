/** @type {import('next').NextConfig} */
const API_URL = (process.env.API_URL || 'http://localhost:4000').replace(/\/$/, '');

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  images: { unoptimized: true },
  // Le navigateur parle toujours à /api/* (même origine) : le cookie httpOnly de rafraîchissement
  // reste donc un cookie « first-party » et aucun réglage CORS n'est nécessaire.
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${API_URL}/:path*` }];
  },
};

export default nextConfig;
