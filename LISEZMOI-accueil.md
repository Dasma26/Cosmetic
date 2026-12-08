# Accueil en 3 parties + vidéos — Les Soins Dasma

Copiez le contenu de ce dossier à la racine du dépôt (mêmes chemins, fichiers complets).

## Ce qui change
1. **Haut de page** : titre + accroche, grande photo avec bouton ▶ animé (vidéo), « Découvrir nos produits » et « Prendre rendez-vous → » (flèche animée), puis Hydrater / Nourrir / Sublimer juste en dessous (mobile et ordinateur).
2. **Notre sélection de soins** : une seule rangée qui défile au doigt sur mobile, 6 colonnes sur ordinateur, lien « Toute la boutique ».
3. **Votre rituel capillaire** : texte + 2e vidéo + « Découvrir notre histoire », puis bandeau de réassurance (fond bordeaux).
- La grille des tresses et la newsletter ne sont plus sur l'accueil (masquées, réactivables).

## Après le déploiement
1. Backend : `cd backend && npm run home:v2 -- --dry-run` (aperçu), puis `npm run home:v2` (applique sur la base DATABASE_URL).
   Seuls les textes d'origine sont remplacés ; une copie de l'ancien accueil est créée dans `backend/prisma/backups/`.
2. Admin › Contenu › Pages › Accueil :
   - « Bandeau d'accueil » : Photo (couverture) + **Vidéo** (Téléverser ou Lien YouTube/Vimeo) + Format (vertical / horizontal) → Enregistrer.
   - « Rituel » : même chose pour la 2e vidéo.
   Les vidéos (MP4 conseillé, 100 Mo max) partent par morceaux de 4 Mo : aucun réglage Vercel/CORS à faire.

## Fichiers
Backend : media.controller.ts, media.module.ts, video-upload.service.ts (nouveau), tenant-defaults.ts, prisma/home-v2.ts (nouveau), package.json, README.md, .gitignore
Web : blocks.tsx, video-block.tsx, block-editor.tsx, lib/video.ts, lib/video-upload.ts (nouveau)
