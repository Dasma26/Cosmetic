# Économie des heures de calcul Neon (et site qui ne plante plus en cas de panne de base)

## Le problème
Le serveur lançait 8 tâches automatiques indépendantes (certaines **chaque minute**) et la sonde de santé de l'hébergeur
interrogeait la base. Neon ne se mettait donc jamais en veille et facturait du calcul 24 h/24 : les 100 heures
gratuites du mois ont été consommées en moins de 3 semaines.

## Ce qui change (backend uniquement)
1. **Un seul passage toutes les 15 minutes** (`jobs/schedule.ts`, `jobs/jobs.module.ts`) : commandes à expirer,
   créneaux non payés, rappels de rendez-vous et campagnes à chaque passage ; demandes d'avis et paniers abandonnés
   toutes les 1 à 2 heures. Une tâche en échec n'arrête pas les autres et est retentée au passage suivant.
2. **Aucune requête la nuit** : de 22 h à 7 h (heure de Paris) le passage ne fait rien, la base peut dormir.
   Au premier passage du matin tout est rattrapé (rappels, expirations). Le nettoyage quotidien reste autorisé.
3. **La sonde `/health` ne touche plus la base.** Pour tester aussi la base : `/health?deep=1`.
4. **Base indisponible = erreur passagère (503)** au lieu de « Erreur de base de données » (500) : le site réessaie
   tout seul pendant quelques secondes (réseau lent, base qui se réveille) et le visiteur voit « Service
   momentanément indisponible ». Les erreurs de connexion Neon (P1001, P1002, P1017, P2024…) sont reconnues, y
   compris quand le quota est dépassé. Les vraies erreurs de données restent des erreurs.
5. Contient aussi les fichiers de l'e-mail de demande d'avis après rendez-vous (identiques à l'envoi précédent) :
   sans danger si vous les aviez déjà appliqués.

Estimation : les tâches seules consomment environ 35 % du temps en journée, rien la nuit, soit environ 40 h de
calcul par mois contre plus de 180 h avant. Les visiteurs réveillent la base en plus, c'est normal.

## Réglages facultatifs (variables d'environnement Render, aucune n'est obligatoire)
| Variable | Défaut | Rôle |
|---|---|---|
| `JOBS_TICK_MINUTES` | `15` | Minutes entre deux passages (de 5 à 120) |
| `JOBS_QUIET_HOURS` | `22-7` | Pause des tâches (heures, `off` pour la désactiver) |
| `JOBS_TZ` | `Europe/Paris` | Fuseau horaire de la pause |

## À faire sur Render (une fois)
- Dans `DATABASE_URL`, garder l'adresse « pooler » de Neon et ajouter à la fin : `&connect_timeout=15&pool_timeout=20&connection_limit=5`
  (laisse à Neon le temps de se réveiller, sans saturer les connexions). Modifier l'URL dans Render, jamais dans le code ni dans une conversation.
- Vérifier que le « Health Check Path » du service est `/health` (ou vide).
- Ne pas brancher de surveillance externe (UptimeRobot…) sur une adresse qui lit la base.

## Important
Ce zip réduit la consommation **à partir de maintenant**. Il ne lève pas le blocage actuel : la base reste bloquée
jusqu'à la mise à niveau de Neon ou la réinitialisation mensuelle.

## Fichiers (à extraire à la racine du dépôt)
backend/src/modules/jobs/{jobs.module.ts, schedule.ts, review-requests.ts}, backend/src/common/filters/{prisma-exception.filter.ts, db-availability.ts},
backend/src/modules/health/health.module.ts, backend/src/modules/notifications/default-templates.ts,
backend/test/{jobs-schedule.spec.ts, review-requests.spec.ts}
