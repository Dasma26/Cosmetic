# Étiquettes de transport automatiques avec Sendcloud

## Ce que ça fait
Dans l'admin, sur une commande payée : « Ajouter un colis » → onglet **Étiquette Sendcloud**.
1. La plateforme demande à Sendcloud les transporteurs disponibles pour l'adresse et le poids de la commande
   (Colissimo, Chronopost, Mondial Relay… selon ce qui est activé dans Sendcloud), triés du moins cher au plus cher.
2. Un clic sur « Créer l'étiquette » : Sendcloud génère l'étiquette, le numéro de suivi revient tout seul,
   le colis est enregistré, la commande passe à « Expédiée » et la cliente reçoit l'e-mail « Votre colis est en route ».
3. Bouton **Étiquette** sur la fiche du colis pour ouvrir/imprimer le PDF.
4. Quand le transporteur livre, Sendcloud prévient la plateforme (webhook) : le colis et la commande passent
   à « Livrée » sans saisie.
La saisie manuelle reste disponible (onglet « Saisie manuelle »). Sans clés Sendcloud sur le serveur, rien ne change
dans l'admin : l'onglet n'apparaît pas.

## À faire une fois
**Dans Sendcloud**
1. Réglages → Adresses d'expédition : l'adresse du salon (nom, adresse, téléphone, e-mail).
2. Facturation : compléter la société et le moyen de paiement (nécessaire pour acheter des étiquettes).
3. Réglages → Intégrations → « Sendcloud API » → connecter. Copier la **clé publique** et la **clé secrète**.
   Les mettre uniquement dans Render (jamais dans le code, un e-mail ou une conversation).
4. Transporteurs activés (Expédition → Transporteurs) : Colissimo, Chronopost, Mondial Relay (déjà fait).

**Dans Render → Environment** (puis redéploiement)
| Variable | Valeur |
|---|---|
| `SENDCLOUD_PUBLIC_KEY` | clé publique de l'intégration |
| `SENDCLOUD_SECRET_KEY` | clé secrète de l'intégration |
| `SENDCLOUD_WEBHOOK_SECRET` | la « Clé de signature webhook » que vous choisissez dans Sendcloud (même valeur des deux côtés) |
| `SENDCLOUD_FROM_POSTAL_CODE` | `78440` (facultatif : rend les tarifs plus précis) |
| `SENDCLOUD_SENDER_ADDRESS_ID` | facultatif : numéro de l'adresse d'expédition si vous en avez plusieurs (sinon la première) |

**Webhook de livraison** : dans l'intégration Sendcloud API, URL de webhook =
`https://cosmetic-api-v0u0.onrender.com/webhooks/sendcloud` (la signature est vérifiée avec la « Clé de signature webhook » : 16 caractères minimum, avec majuscule, minuscule, chiffre et caractère spécial ; la même valeur dans Sendcloud et dans `SENDCLOUD_WEBHOOK_SECRET` sur Render).

**Poids des produits** : renseigner le poids de chaque produit (Produits). Sinon un poids minimum de 100 g est utilisé
et le tarif peut être sous-estimé ; le poids du colis reste modifiable avant de créer l'étiquette.

## Limites de cette première version
- Livraison à domicile uniquement (les options « point relais » sont masquées pour l'instant).
- Un colis par étiquette, pour tout ce qui reste à expédier. Pour une expédition partielle : saisie manuelle.
- Pays hors Union européenne (douane) : non géré ici, utiliser Sendcloud directement puis la saisie manuelle.
- Une seule boutique par compte Sendcloud (les clés sont globales au serveur).
- À tester avec une vraie commande de test avant la mise en service : je n'ai pas pu appeler Sendcloud depuis mon environnement.

## Fichiers
backend/src/modules/sendcloud/ (sendcloud.logic.ts, sendcloud.service.ts, sendcloud.controller.ts), backend/src/app.module.ts,
backend/test/sendcloud.spec.ts, web/src/components/admin/sendcloud-panel.tsx,
web/src/app/admin/(panel)/commandes/[id]/page.tsx
