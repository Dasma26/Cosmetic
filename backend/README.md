# Les Soins Dasma — API (backend)

Plateforme e-commerce + rendez-vous (tresses) + administration, **multi-boutiques (marque blanche)**.
NestJS 11 · TypeScript · Prisma (PostgreSQL) · Redis/BullMQ · Stripe · Sharp · web-push.

> Rien n'est écrit en dur : thème, logo, textes, menus, pages, e-mails, horaires, livraison, TVA, délais d'annulation… tout est stocké en base et modifiable depuis l'administration.

---

## 1. Démarrage rapide

```bash
npm install
cp .env.example .env            # puis adapter les valeurs (JWT_ACCESS_SECRET : 32 caractères minimum)
docker compose up -d            # PostgreSQL + Redis + Mailpit (boîte mail de test : http://localhost:8025)
npx prisma migrate dev --name init   # crée les tables (à lancer UNE fois, commit du dossier prisma/migrations)
# (si vous aviez déjà une base : npx prisma migrate dev --name campagnes-avis-paniers)
npm run db:seed                 # boutique « dasma », super-admin, admin, données de démonstration
npm run db:catalogue            # catalogue réel (9 produits, photos, prestation microlocks) — nécessite STORAGE_DRIVER=s3 (R2)
npm run start:dev               # API sur http://localhost:4000 — Swagger : http://localhost:4000/docs
```

Comptes créés par le seed : voir `SEED_*` dans `.env` (si un mot de passe est vide, il est généré et affiché une seule fois).
En production : `npx prisma migrate deploy` puis `npm run build && npm run start:prod` (ou `Dockerfile`).

### Variables importantes

| Variable | Rôle |
|---|---|
| `DEFAULT_TENANT_SLUG` | Boutique utilisée quand aucun `X-Tenant` / domaine n'est fourni |
| `WEB_URL`, `API_URL`, `CORS_ORIGINS` | Liens des e-mails, fichiers `.ics`, CORS (liste séparée par des virgules) |
| `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET` | Paiements (sans clé : mode simulation, développement uniquement) |
| `MAIL_PROVIDER` = `smtp` \| `resend` \| `log` | Envoi d'e-mails (`log` = affichés dans la console) |
| `VAPID_*` | Notifications push (`npm run vapid:generate`) |
| `STORAGE_DRIVER` = `local` \| `s3` | Photos : disque local (dev) ou S3 / Cloudflare R2 (prod) |
| `REMOVE_BG_API_KEY` | Détourage automatique des photos (optionnel) |

Le tableau **Admin → Réglages → État des intégrations** (`GET /admin/settings/status`) indique ce qu'il reste à brancher.

---

## 2. Brancher les services

**Stripe** — créer un webhook vers `https://<api>/webhooks/stripe` avec les événements `payment_intent.succeeded` et `payment_intent.payment_failed`, copier le secret dans `STRIPE_WEBHOOK_SECRET`. En local : `stripe listen --forward-to localhost:4000/webhooks/stripe`.
Les moyens de paiement activés dans Stripe (carte, Apple Pay, Google Pay, PayPal…) apparaissent automatiquement dans le Payment Element. Pour un client en marque blanche avec son propre compte : `stripeAccountId` (Stripe Connect) sur la boutique.

**Connexion Google** — créer un « ID client OAuth » (application Web) dans Google Cloud Console, y autoriser l'URL du site (origines JavaScript autorisées), puis renseigner `GOOGLE_CLIENT_ID`. Le bouton apparaît automatiquement sur les pages de connexion et d'inscription.

**Campagnes newsletter** — Admin → Newsletter → Campagnes : rédaction FR/EN, aperçu, test, envoi immédiat ou programmé (traité par la file BullMQ ; Redis requis). Seules les abonnées confirmées reçoivent la campagne, chacune dans sa langue, avec lien de désinscription.

**Paniers abandonnés** — Réglages › Commande : activation, délai (1–72 h) et code promo offert ; suivi et relance manuelle dans Admin → Paniers abandonnés. Une seule relance automatique par panier ; le lien reprend le panier d'une visiteuse sans compte.

**Avis avec photos** — jusqu'à 4 photos par avis (envoyées à `/catalog/reviews/photos`), modérées avec l'avis ; l'administratrice peut retirer une photo.

**E-mails** — configurer `MAIL_FROM` avec un domaine que vous possédez, puis ajouter chez l'hébergeur DNS les enregistrements **SPF, DKIM et DMARC** fournis par le service d'envoi (sinon les messages finissent en spam).

**Push** — `npm run vapid:generate`, copier les clés dans `.env`. Le front s'abonne via `GET /notifications/push/public-key` puis `POST /notifications/push/subscribe`.

---

## 3. Fonctionnement

### Multi-boutiques
Chaque table métier porte un `tenantId`. La boutique est identifiée par l'en-tête **`X-Tenant`** (slug), sinon par le nom de domaine (`TenantDomain`), sinon `DEFAULT_TENANT_SLUG`. Un jeton d'une boutique est refusé sur une autre. Le super-administrateur crée de nouvelles boutiques via `POST /platform/tenants` : site complet pré-configuré (pages, menus, modèles d'e-mails FR/EN, transporteurs, zones de livraison, horaires) + invitation de la propriétaire par e-mail.

### Authentification
- Web : jeton d'accès (15 min) + **refresh token en cookie httpOnly** (rotation + détection de réutilisation).
- Application mobile : ajouter `X-Client: mobile`, le refresh token est alors renvoyé dans le corps.
- Connexion Google, vérification d'e-mail, réinitialisation de mot de passe, **2FA TOTP** pour l'équipe.
- Rôles : `SUPER_ADMIN`, `ADMIN`, `STAFF` (droits : catalogue, commandes, expéditions, agenda, clientes, contenu, marketing, réglages, rapports), `CUSTOMER`.

### Commandes & stock
Le stock est **réservé atomiquement** à la création de la commande (aucune survente), libéré si le paiement échoue ou expire (tâche planifiée) et restitué en cas d'annulation/remboursement. Les kits consomment le stock de leurs composants. Un paiement tardif (après expiration) est rattrapé automatiquement ou remboursé si le stock a disparu.

### Expédition & suivi
`POST /admin/orders/:id/shipments` avec transporteur + **numéro de suivi** : le lien de suivi est généré automatiquement (Colissimo, Chronopost, Mondial Relay, DHL, UPS… modèles d'URL modifiables) et la cliente est **immédiatement prévenue** par e-mail + notification push. Expéditions partielles, renvoi de la notification, marquage « livré ».

### Rendez-vous
- Créneaux calculés à partir des horaires hebdomadaires, congés / plages bloquées / ouvertures exceptionnelles, capacité (postes), durée de la prestation + options, temps de pause, délai minimum et horizon de réservation.
- **Aucun double rendez-vous possible** : verrou par boutique (PostgreSQL advisory lock) + revérification dans la transaction.
- Acompte (pourcentage ou montant) : le créneau est bloqué pendant `holdMinutes` puis libéré automatiquement. Annulation gratuite jusqu'à `cancelNoticeHours` avant le rendez-vous (acompte remboursé), au-delà l'acompte est conservé — tout est réglable.
- Rappels J-1 et H-2 (réglables), fichier `.ics` et lien Google Agenda dans les e-mails, liste d'attente quand une journée est complète, création par téléphone et glisser-déposer côté admin.

### Tâches planifiées (BullMQ, une seule exécution même avec plusieurs instances)
Expiration des commandes non payées · libération des créneaux non réglés · rappels de rendez-vous · relance de panier abandonné (réglable/désactivable) · purge quotidienne des sessions, jetons, journaux.

### Photos
Envoi → conversion WebP/AVIF/JPEG en plusieurs tailles, point focal, retouches non destructives (recadrage, luminosité, filigrane…), détourage optionnel, **cadres** (arche, arrondi, cercle, bordure décalée, polaroïd, feuillage, aucun). Les réponses fournissent `srcset`, `alt`, cadre et point focal.

### Vidéos (accueil, rituel)
Envoyées depuis l'administration par morceaux de 4 Mo (`POST /admin/media/videos/chunk`) : chaque morceau passe par le proxy `/api` du site sans dépasser sa limite de 4,5 Mo, l'API rassemble le fichier (MP4, WebM ou MOV, 100 Mo max, signature vérifiée) puis l'enregistre dans le stockage (`<boutique>/videos/…`). Aucun réglage CORS supplémentaire.

### Accueil en 3 parties
`npm run home:v2 -- --dry-run` montre puis `npm run home:v2` applique le nouvel accueil sur une base existante : textes d'origine remplacés (jamais les textes personnalisés), prestations et newsletter **masquées** (réactivables), copie de l'ancien accueil dans `prisma/backups/`.

### Contenu éditable
Pages à blocs (accueil, à propos, contact, pages légales, pages libres), menus, FAQ, bandeau d'annonce, galerie de réalisations, messages de contact, newsletter (double opt-in) — `GET /site/config` livre au site et à l'application mobile le thème clair/sombre (clair par défaut), le logo, les menus, les langues et les modules actifs.

### Données personnelles (RGPD)
Export JSON (`GET /account/export`), suppression du compte avec anonymisation (les commandes et factures sont conservées 10 ans, obligation comptable), consentement newsletter, préférences de notification par catégorie.

---

## 4. Routes

Liste complète : [`docs/ROUTES.md`](docs/ROUTES.md) (générée) et Swagger sur `/docs`. Grandes familles :

| Préfixe | Contenu |
|---|---|
| `/site` | Configuration, accueil, pages, FAQ, galerie, contact, newsletter, sitemap |
| `/catalog`, `/cart`, `/checkout`, `/shipping` | Boutique, panier (invité ou connecté), tunnel de commande, options de livraison |
| `/booking` | Prestations, calendrier, créneaux, réservation, `.ics`, liste d'attente |
| `/auth`, `/account` | Connexion, profil, adresses, commandes, rendez-vous, favoris, préférences, RGPD |
| `/admin/*` | Tableau de bord, commandes, expéditions, produits, catégories, médias, agenda, prestations, clientes, équipe, contenu, messages, newsletter, promotions, e-mails, réglages |
| `/platform` | Console super-admin (boutiques, domaines) |
| `/webhooks/stripe`, `/health` | Paiements, sonde de santé |

---

## 5. Qualité & sécurité

- `npm run typecheck` · `npm test` (logique des créneaux, `.ics`, traductions) · `npm run build`.
- Mots de passe **argon2id**, limitation de débit globale + limites strictes (connexion, contact, newsletter), Helmet, CORS restreint, validation stricte de toutes les entrées, journal d'audit des actions d'administration, aucune donnée de carte stockée.
- Les prix sont toujours recalculés côté serveur ; les montants sont en centimes.

---

## 6. Pistes d'enrichissement (non incluses)

Fidélité (les points sont déjà stockés sur la fiche cliente) · cartes cadeaux · codes parrainage · campagnes e-mail depuis l'admin · abonnement « recharge de produits » · quiz « routine capillaire » · avis avec photos mis en avant sur le site · synchronisation Google Agenda · export comptable (FEC).
