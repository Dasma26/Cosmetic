# Programme revendeurs — Les Soins Dasma

Copiez le contenu de ce dossier à la racine du dépôt (mêmes chemins, fichiers complets).
Aucune nouvelle dépendance. Aucun commit ni push n'a été fait.

## Déploiement
1. Backend d'abord. La migration `20261213100000_resellers` s'applique au démarrage (Dockerfile) ;
   sinon : `cd backend && npm run prisma:generate && npm run prisma:deploy`.
2. Puis le web (Vercel).

## À faire après le déploiement
1. Admin › Revendeurs › Règles : « Modifier », vérifier minimums, paliers, livraison, puis « Enregistrer ».
2. Admin › Contenu › Pages › « Conditions de vente revendeurs » : **à faire relire par un juriste**.
3. Admin › Produits : saisir le coût de revient pour que le simulateur de marge soit utile.
4. Admin › Équipe : les demandes sont visibles avec le droit « clientes », les règles avec le droit « réglages ».

## Le parcours
- La personne remplit « Devenir revendeur » (/devenir-revendeur).
- Vous recevez la demande (e-mail, notification, tableau de bord), vous échangez avec elle.
- « Approuver » : son compte client devient revendeur, ou elle reçoit un e-mail pour choisir son mot de passe.
- Elle commande depuis « Espace revendeur » (/compte/revendeur). Paiement avant expédition.
- Vous pouvez suspendre, réactiver, ou accorder une remise négociée à une seule personne.

## Règles de départ (toutes modifiables par l'admin)
Bronze dès 24 articles : -25 % · Argent dès 60 : -30 % · Or dès 120 : -35 %.
Première commande : 30 articles minimum, ensuite 24. Codes promo non cumulables.
Les prix publics sont « conseillés » : on ne peut pas imposer un prix de revente minimum.

## Corrigé au passage
TVA : avec le réglage « Assujettie à la TVA », elle n’était ni calculée ni affichée sur les factures.
Factures PDF : les montants à partir de 1 000 € s'affichaient « 1 /494,00 € ».
