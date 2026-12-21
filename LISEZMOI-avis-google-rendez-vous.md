# Demande d'avis Google après chaque rendez-vous

## Ce que ça fait
Quelques heures après la fin d'un rendez-vous, la cliente reçoit un e-mail (FR ou EN selon sa langue) avec un bouton « Laisser un avis Google ». Une notification dans l'appli est aussi créée si elle a un compte.

Garde-fous intégrés :
- **une seule demande par rendez-vous**, même si le serveur redémarre (le rendez-vous est marqué avant l'envoi) ;
- **au plus une demande par mois** pour une même adresse e-mail (une cliente qui vient chaque semaine n'est pas harcelée) ;
- seuls les rendez-vous **confirmés ou réalisés** sont concernés : annulés et « absente » sont ignorés ;
- rien n'est envoyé si le lien d'avis n'est pas renseigné, ou si l'option est désactivée ;
- pas de rattrapage ancien : un rendez-vous terminé depuis plus de 48 h après le délai n'est pas relancé (on ne réveille pas d'anciennes clientes après une panne) ;
- la cliente peut couper les e-mails « marketing » dans ses préférences : c'est respecté.

La vérification tourne toutes les 30 minutes.

## À faire après l'installation
1. Copier les fichiers dans le dépôt (dossiers `backend/` et `web/`), puis `git add` / `commit` / `push` comme d'habitude. **Aucune migration** : rien ne change dans la base.
2. Google : ta fiche → *Demander des avis* → copier le lien (de la forme `https://g.page/r/…/review`).
3. Admin → **Réglages → Référencement → Visibilité sur Google** :
   - coller le lien dans « Lien « Laisser un avis » » ;
   - vérifier l'interrupteur « Demander un avis Google après chaque rendez-vous » (activé par défaut) ;
   - régler le délai (3 h par défaut ; entre 1 et 72 h) ;
   - Enregistrer.
4. Optionnel : le texte de l'e-mail se modifie dans l'admin, dans la liste des modèles d'e-mails, sous le nom **appointment.review**. Pour les boutiques déjà créées, le modèle par défaut est utilisé tant que tu ne l'as pas modifié.

## Pour tester
Prends un rendez-vous de test avec ta propre adresse, fixe le délai à 1 h, et attends 1 h après sa fin (ou crée un rendez-vous passé depuis l'agenda). Les envois apparaissent dans le journal des e-mails (modèle `appointment.review`) et dans les logs Render : « demande(s) d'avis Google envoyée(s) ».

> L'API Render gratuite s'endort : la tâche ne tourne que quand le service est réveillé. Si tu as peu de trafic, un rappel (« cron ») qui appelle ton API toutes les 10 minutes évite de manquer des envois ; sinon l'e-mail part simplement au prochain réveil, dans la limite des 48 h de fenêtre.

## Fichiers
- `backend/src/modules/jobs/review-requests.ts` (nouveau) : règles (réglages, fenêtre d'envoi)
- `backend/src/modules/jobs/jobs.module.ts` : tâche planifiée `appointment-review-requests`
- `backend/src/modules/notifications/default-templates.ts` : modèle d'e-mail `appointment.review`
- `backend/test/review-requests.spec.ts` (nouveau) : 6 tests
- `web/src/components/admin/settings-sections.tsx` : interrupteur + délai dans Référencement
- `web/src/lib/types.ts` : types des nouveaux réglages
