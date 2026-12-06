# Les Soins Dasma — Web (Next.js 15)

**Vitrine publique** (accueil à blocs, boutique, panier, paiement Stripe, rendez-vous, galerie, FAQ, contact), espaces **cliente** (`/compte`) et **administration** (`/admin`) de la plateforme, 100 % web, responsive (mobile → grand écran), thème clair par défaut / sombre sur action, FR/EN, tout piloté par l'API (white-label, multi-boutiques).

## Installation

```bash
cp .env.example .env.local      # puis ajuster API_URL et NEXT_PUBLIC_TENANT
npm install
npm run dev                     # http://localhost:3000
npm run build && npm start      # production
```

Le backend NestJS doit tourner (par défaut `http://localhost:4000`) :

```bash
cd ../backend && npx prisma migrate dev --name init && npm run seed && npm run start:dev
```

## Variables d'environnement

| Variable | Rôle |
|---|---|
| `API_URL` | Adresse de l'API, utilisée côté serveur par le proxy `/api/*` |
| `NEXT_PUBLIC_TENANT` | Slug de la boutique (en-tête `X-Tenant`) ; vide si l'API déduit la boutique du domaine |
| `NEXT_PUBLIC_UPLOAD_URL` | Optionnel : envoi direct des photos vers l'API (CORS requis) |
| `NEXT_PUBLIC_SITE_URL` | URL publique du site (sitemap.xml, robots.txt) |

La connexion Google et le paiement par carte sont activés automatiquement dès que `GOOGLE_CLIENT_ID` et `STRIPE_PUBLISHABLE_KEY`/`STRIPE_SECRET_KEY` sont renseignés **côté API** (le web les lit dans `/site/config`). Sans clé Stripe, le paiement est simulé (démo).

## Fonctionnement

- Le navigateur appelle toujours `/api/*` (même origine) ; Next le renvoie vers `API_URL`. Le cookie de rafraîchissement reste *first-party*, sans CORS.
- Jeton d'accès gardé en mémoire, renouvelé automatiquement (une seule requête de refresh à la fois).
- Couleurs, polices, logos, langues, fuseau et modules viennent de `/site/config` : changer un réglage dans l'admin change le site pour tout le monde.
- Fiches enregistrées (profil, réglages, prestations, produits…) : champs **verrouillés** tant que « Modifier » n'est pas pressé.

## Routes

| Zone | Pages |
|---|---|
| Auth | `/connexion`, `/inscription`, `/mot-de-passe-oublie`, `/compte/reinitialiser`, `/compte/verification` |
| Cliente `/compte` | accueil, commandes (+ suivi, facture), rendez-vous (+ replanification), adresses, favoris, profil, sécurité (2FA, sessions, export/suppression RGPD), préférences, notifications + push |
| Admin `/admin` | tableau de bord, commandes (expédition partielle, n° de suivi, remboursement), produits (variantes, kits, cadres photo), catégories, médiathèque (studio photo), avis (photos clientes modérables), agenda (glisser-déposer, horaires, congés), prestations, clientes, messages, newsletter (**campagnes** : éditeur FR/EN, aperçu, test, programmation, suivi d'envoi), **paniers abandonnés** (suivi + relance), promotions, contenu (pages à blocs, menus, FAQ, bandeaux, galerie), livraison (zones, tarifs, transporteurs), e-mails (éditeur FR/EN + aperçu), réglages, équipe, profil, notifications |
| Super-admin | `/admin/plateforme` (boutiques, domaines, création guidée) |
| Vitrine | `/`, `/boutique` (+ catégories, fiche produit avec avis photos), `/panier` (reprise via lien de relance), `/commande`, `/suivi`, `/rendez-vous`, `/galerie`, `/faq`, `/contact`, pages libres `/[slug]` |
| Public | `/newsletter/merci`, `/newsletter/desinscription` |

Connexion admin : `/admin/connexion`. Le menu admin n'affiche que ce que les droits de la personne permettent (`catalog`, `orders`, `shipping`, `agenda`, `customers`, `content`, `marketing`, `settings`, `reports`).

## Structure

```
src/
  app/            routes (groupes : (auth), compte/(space), admin/(panel))
  components/
    ui/           kit (Button, Field, Modal/Drawer, DataTable, EditableSection…)
    admin/        briques admin (éditeur de produit, de blocs, agenda, contenu, réglages…)
    shared/       panneaux partagés cliente/admin (sécurité, préférences, notifications)
    shell/        coques (compte, admin, navigation, cloche)
  lib/            api, auth, i18n, thème, fuseaux horaires, push
public/sw.js      service worker des notifications push
```

## Blocs de pages (constructeur)

Chaque bloc : `{ id, type, visible, data }`. Types : `hero`, `benefits`, `collection`, `ritual`, `services`, `newsletter`, `reassurance`, `richText`, `image`, `gallery`, `faq`, `testimonials`, `cta`, `contact`. Les champs textuels sont des objets par langue (`{ fr, en }`). Le schéma de chaque bloc est dans `components/admin/block-editor.tsx` — le futur site public lit ces mêmes données via `GET /site/home` et `GET /site/pages/:slug`.

## Suite logique

Vitrine publique (accueil, boutique, fiche produit, panier, paiement, tunnel de réservation) : les données et l'API sont prêtes, les liens `/boutique/{slug}` de l'espace cliente pointent vers elle.

## Application installable (PWA)

Le site s'installe sur l'écran d'accueil (Android, iPhone, ordinateur) : `manifest.webmanifest` et les icônes `/pwa/icon` sont générés à partir de la boutique (nom, couleur principale, langue), donc rien n'est écrit en dur. Le service worker `public/sw.js` fournit la page hors ligne `/hors-ligne`, met en cache les fichiers de l'application et gère les notifications push ; l'API, l'authentification et `/admin` ne sont jamais mis en cache. L'invitation « Installer » apparaît après 20 s de visite (« plus tard » = 14 jours) et un bouton est présent dans le pied de page. Sur iPhone, une fenêtre explique « Partager → Sur l'écran d'accueil ». La PWA ne s'active qu'en production (`npm run build && npm start`) et en HTTPS.

## Vidéos courtes

Bloc **Vidéos courtes** (Contenu › Pages › Ajouter un bloc) : liens YouTube (dont Shorts), Vimeo ou fichier `.mp4/.webm` hébergé en HTTPS, format vertical ou horizontal, image de couverture facultative. Lecteur plein écran, défilement à l'aimant sur mobile. Les fichiers vidéo lourds sont à héberger chez YouTube/Vimeo, Cloudflare R2 ou Bunny plutôt que sur le serveur de l'API.
