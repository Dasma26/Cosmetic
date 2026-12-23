# Réservations 2027 et congés qui ne bloquent pas

## Mise à jour : agenda mobile et grisé complet
- **Téléphone** : l'agenda affiche un jour à la fois (c'est voulu, l'écran est étroit), mais on ne voyait que ce jour sans repère. Une **barre des 7 jours de la semaine** est maintenant en haut (jour sélectionné en couleur, point = il y a des rendez-vous, jour grisé et barré = fermé). On peut aussi **balayer** l'écran à gauche/droite pour changer de jour, et la colonne des heures n'est plus rognée.
- **Libellé « Aujourd'hui »** : ce bouton est un raccourci pour revenir à aujourd'hui, il ne change donc pas. À côté de la date, un libellé relatif apparaît : « Aujourd'hui », « Demain », « Après-demain », « Hier », « Dans 5 jours »… (sur ordinateur : « Cette semaine », « Semaine prochaine »…). Le bouton « Aujourd'hui » est coloré quand on est sur aujourd'hui, et le petit icône calendrier permet de sauter directement à une date.
- **Tout ce qui n'est pas réservable est grisé** : jours et heures hors horaires d'ouverture (ex. mercredi fermé), congés, plages bloquées et mode vacances (Réglages). Les ouvertures exceptionnelles réouvrent la plage.

## Mise à jour : congé visible dans l'agenda
Le congé saisi par ta cliente est « 25 déc. 08:00 → **1 déc. 2027** 23:59 » : il bloque donc **toutes les réservations pendant près d'un an** (c'est ce qui grise janvier 2027 côté clientes). Il faut le vérifier avec elle : voulait-elle le 1er **janvier** 2027 ?
Autre cause de confusion : l'agenda de l'admin n'affichait pas les congés, donc le calendrier semblait « ouvert ». Désormais :
- les congés et plages bloquées apparaissent en **hachuré** dans le calendrier (avec le motif ou « Fermé »), et la journée porte l'étiquette « Fermé » ;
- un clic sur un créneau fermé demande confirmation avant de créer un rendez-vous (l'admin peut forcer, par exemple pour une cliente au téléphone) ;
- enregistrer une fermeture de plus de 45 jours demande confirmation (garde-fou contre une année saisie par erreur).

## Ce que j'ai vérifié
- **Calcul des créneaux (serveur)** : il est correct. Un congé couvrant une journée entière bloque bien tous les créneaux, et l'horizon de réservation est bien appliqué. Je l'ai prouvé avec 5 nouveaux tests (`backend/test/availability-horizon.spec.ts`).
- **Problème 1 : 2027 non réservable.** Le calendrier public ne propose que les jours situés dans « Réservable jusqu'à (jours) » (Admin → Réglages → Réservation). Cette valeur vaut 60 par défaut et ne pouvait pas dépasser 365. Si elle est basse (7, 14, 30…), tout ce qui est au-delà reste grisé : c'est exactement ce que montre la capture de janvier 2027.
- **Problème 2 : congés qui ne bloquent pas.** L'écran de congés demandait « Début » et « Fin » avec des heures. Un congé du 28/12 de 12:00 à 23:59 laisse donc le matin réservable, et un congé de plusieurs jours demande de bien modifier la date de fin. Rien n'indiquait si la journée entière était bloquée.

## Ce qui change
1. **Congés** (Agenda → Congés → Ajouter) : nouveau mode **« Journées entières »** par défaut. On choisit seulement « Du … au … (inclus) » ; les heures (00:00 → 23:59, heure de Paris) sont gérées automatiquement. Un résumé confirme « 14 jours entiers : aucune réservation possible ». Le mode **« Plage horaire »** reste disponible pour bloquer une partie de journée.
2. **Liste des congés** : chaque ligne indique « 28 déc. → 3 janv. · Journée(s) entière(s) : aucune réservation possible » ou « Plage horaire », pour voir tout de suite s'il s'agit d'un jour complet.
3. **Horizon** : maximum porté de 365 à **730 jours**, avec la date limite affichée sous le champ et des boutons 3 mois / 6 mois / 1 an / 2 ans.
4. **Calendrier client** : si un mois n'a aucun créneau libre, un lien « Voir le mois suivant » s'affiche (au lieu d'un calendrier vide).

## À faire (2 minutes, après le déploiement)
1. Admin → **Réglages → Réservation** → « Réservable jusqu'à » : clique sur **1 an** (ou 2 ans) → Enregistrer. C'est ce réglage qui ouvre 2027 aux clientes.
2. Admin → **Agenda → Horaires** : vérifie que les jours d'ouverture sont bien renseignés (un jour sans horaire n'a jamais de créneau).
3. **Les congés déjà saisis** : ouvre Agenda → Congés. Ceux qui sont marqués « Plage horaire » ne bloquent qu'une partie de la journée. Supprime-les et recrée-les en « Journées entières ».
4. Teste en navigation privée : une date de congé doit apparaître grisée dans le calendrier de réservation.

## Rendez-vous déjà pris pendant un congé
Poser un congé n'annule pas les rendez-vous existants : l'écran les liste (« X rendez-vous déjà pris sur cette période ») et il faut les déplacer depuis l'agenda.

## Fichiers
- `backend/src/modules/settings/settings.service.ts` : horizon maximum 730 jours
- `backend/test/availability-horizon.spec.ts` (nouveau) : tests horizon et congés
- `web/src/components/admin/availability-panels.tsx` : congés en journées entières
- `web/src/components/admin/settings-sections.tsx` : réglage de l'horizon
- `web/src/components/shared/slot-picker.tsx` : lien « Voir le mois suivant »
- `web/src/app/admin/(panel)/agenda/view.tsx` : congés hachurés dans l'agenda + confirmation sur créneau fermé
