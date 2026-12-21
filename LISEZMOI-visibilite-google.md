# Visibilité Google — Les Soins Dasma (lessoinsdasma.fr)

Ce que ce lot ajoute au site, puis ce qu'il reste à faire hors du code (dans l'ordre d'importance).

## 1. Ce qui est dans le code

| Nouveauté | Effet pour Google |
|---|---|
| Titres, descriptions et lien canonique **uniques par page**, envoyés par le serveur | Avant : un seul titre pour tout le site, fixé après coup par JavaScript |
| Données structurées **HairSalon** (nom, adresse, téléphone, horaires, prestations, réservation, fiches officielles) dans toutes les pages | Google comprend que c'est un salon, où il se trouve et quand il ouvre |
| Page **/salon** : photo, « Ouvert · jusqu'à 18:00 », itinéraire, prestations avec « Réserver », photos, horaires, plan, avis, questions | Reprend l'esprit des pages Reservio / HeadSpaMap, sur votre domaine |
| Une page par soin : **/soins/<nom>** (données structurées Service) | Une adresse = un soin = une chance d'apparaître pour « head spa Jambville » |
| Fiches produit : données structurées Product côté serveur (prix, stock, avis) | Éligible aux résultats boutique gratuits de Google |
| **sitemap.xml** complet et à jour automatiquement (ne pointe plus vers localhost) | Indexation rapide des nouvelles pages |
| **robots.txt** corrigé (adresse du plan du site, pages privées exclues) | Google ne perd pas de temps sur le panier ou l'admin |
| Image de partage automatique (/og) | Belle carte sur WhatsApp, Facebook, iMessage |
| Redirection 301 de `www.lessoinsdasma.fr`, `truehairbydasma.fr` et `www.truehairbydasma.fr` vers `lessoinsdasma.fr` | Une seule adresse officielle, l'ancienne réputation est transférée |
| Réglages → Référencement : lien de la fiche Google, lien « laisser un avis », code Search Console, coordonnées GPS, autres fiches officielles | Tout se règle depuis l'administration, sans toucher au code |

Rien n'est écrit en dur : adresse, téléphone, horaires, prestations et prix viennent de vos réglages.

## 2. À faire dans l'administration (10 minutes)

1. **Réglages → Identité** : nom commercial `Les Soins Dasma`, téléphone, e-mail, adresse complète (rue, code postal, ville). C'est la source de la fiche Google du site.
2. **Rendez-vous → Disponibilités** : les plages d'ouverture sont publiées comme horaires du salon. Elles doivent être identiques à celles de la fiche Google.
3. **Réglages → Référencement** : remplissez le titre, la description, puis la section « Visibilité sur Google » (étapes 4 et 5 ci-dessous).
4. **Prestations** : donnez à chaque soin une vraie description de 2 à 3 phrases (ce qu'il comprend, pour quels cheveux, durée). Elle devient le texte de sa page /soins/…
5. **Contenu → Galerie** : ajoutez de vraies photos du salon et des réalisations, avec un texte alternatif (« Head spa au salon à Jambville »).
6. **Contenu → FAQ** : rédigez vos réponses à des questions que vos clientes posent vraiment (délai de réservation, cheveux lavés ou non avant la séance, durée, enfants acceptés, moyens de paiement, annulation). Elles s'affichent sur /salon et /faq et sont lisibles par Google.
7. **Contenu → Menus** : ajoutez « Le salon » (/salon) au menu du haut si vous avez personnalisé ce menu.

## 3. Vercel (domaines)

- Variable `NEXT_PUBLIC_SITE_URL` = `https://lessoinsdasma.fr` (Production), puis redéployer.
- Settings → Domains : `lessoinsdasma.fr` en domaine principal ; ajouter `www.lessoinsdasma.fr`, `truehairbydasma.fr` et `www.truehairbydasma.fr`. Les redirections 301 sont déjà dans le code ; l'ancien domaine doit pointer vers Vercel pour qu'elles s'appliquent.

## 4. Google Search Console (indexation)

1. https://search.google.com/search-console → Ajouter une propriété.
2. Méthode la plus simple : propriété « Préfixe d'URL » `https://lessoinsdasma.fr` → « Balise HTML » → collez la balise (ou seulement le code) dans Réglages → Référencement → *Code de validation Search Console*, enregistrez, puis cliquez Valider.
3. Sitemaps → ajouter `sitemap.xml`.
4. Inspection d'URL → « Demander une indexation » pour : `/`, `/salon`, `/rendez-vous`, `/boutique` et chaque `/soins/…`.
5. Paramètres → Outil de changement d'adresse si Google propose l'ancien domaine `truehairbydasma.fr`.
6. Bing : Bing Webmaster Tools → « Importer depuis Google Search Console » (30 secondes).

## 5. Fiche d'établissement Google (le plus important pour « près de moi » et Maps)

Une fiche Google Business Profile se règle sur https://business.google.com (c'est elle qui apparaît dans Google et Maps avec les étoiles).

- Nom exactement `Les Soins Dasma` (sans mots-clés ajoutés, Google les refuse).
- Catégorie principale : la plus précise proposée pour un salon de coiffure afro ; catégories secondaires : spa, soins capillaires.
- Site web : `https://lessoinsdasma.fr` — Lien de rendez-vous : `https://lessoinsdasma.fr/rendez-vous`.
- Adresse, téléphone et horaires **identiques** à ceux du site.
- Ajoutez chaque prestation avec son prix, 10 photos minimum (extérieur, intérieur, réalisations), un message de bienvenue.
- Copiez le lien de la fiche et le lien « Demander des avis » dans Réglages → Référencement : le site affiche alors « Laisser un avis Google » sur /salon.
- Un changement de nom important peut demander une nouvelle vérification ; les avis existants restent sur la fiche.

## 6. Mettre toutes les anciennes fiches d'accord (même nom, même adresse, même téléphone)

Google compare toutes les fiches. Une seule différence suffit à diluer la visibilité.

- **Reservio** (true-hair-by-dasma.reservio.com) : renommer, remplacer le site web par `https://lessoinsdasma.fr`. Quand les rendez-vous en cours sont passés, suspendre Reservio pour éviter les doubles réservations avec le nouveau site.
- **PagesJaunes** : la fiche s'appelle encore « True Hair By Dasma » → revendiquer la fiche professionnelle et corriger nom, adresse, site.
- **HeadSpaMap** (et Fresha, Planity, annuaires) : demander la correction du nom, de l'adresse, des horaires (HeadSpaMap affiche « ferme à 19h00 » alors que Reservio indique 18h00) et du site.
- Ajoutez leurs adresses dans Réglages → Référencement → *Autres fiches officielles*.

## 7. Avis

Les avis (étoiles) sont le premier critère visible dans Google. Demandez-en un à chaque cliente satisfaite avec le bouton de /salon (ou un message WhatsApp avec le lien). Le site n'affiche volontairement pas de note déclarée par vous-même dans les données structurées : Google ignore ces auto-évaluations.

## 8. Délais

Indexation des pages : quelques jours. Fiche Google : mise à jour sous 1 à 3 jours. Classement local (Maps, « près de moi ») : plusieurs semaines, il dépend de la proximité, de la cohérence des fiches et des avis.

## Limites connues

- /salon et /soins/… sont rédigées en français (le sélecteur de langue ne les traduit pas encore).
- Pendant le réveil du serveur gratuit Render, une page peut se rafraîchir avec un délai ; le site garde alors la version précédente. Un serveur payant supprime ce cas.
