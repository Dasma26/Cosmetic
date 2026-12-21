import { isHttpUrl } from '../../common/utils/socials';

/** Marque posée sur le rendez-vous une fois la demande d'avis traitée (même liste que les rappels : aucune migration) */
export const REVIEW_MARK = 'review';
/** Un rendez-vous plus ancien que le délai + cette fenêtre n'est plus relancé (ex. serveur arrêté plusieurs jours) */
export const REVIEW_WINDOW_HOURS = 48;
/** Une même cliente ne reçoit pas plus d'une demande par période, même si elle vient souvent */
export const REVIEW_REPEAT_DAYS = 30;

export interface ReviewRequestPlan {
  /** Lien direct « Laisser un avis » de la fiche Google */
  url: string;
  /** Heures entre la fin du rendez-vous et l'envoi */
  delayHours: number;
}

/**
 * Réglages de la demande d'avis (Réglages → Référencement). Pas de lien Google = rien à envoyer.
 * Activée par défaut dès qu'un lien est renseigné ; désactivable ; délai de 1 h à 72 h (3 h par défaut).
 */
export function reviewRequestPlan(seo: Record<string, unknown> | null | undefined): ReviewRequestPlan | null {
  const s = seo ?? {};
  if (s.reviewRequestEnabled === false) return null;
  const url = typeof s.googleReviewUrl === 'string' ? s.googleReviewUrl.trim() : '';
  if (!url || !isHttpUrl(url)) return null;
  const n = Number(s.reviewRequestDelayHours);
  const delayHours = Number.isFinite(n) && n >= 1 ? Math.min(Math.round(n), 72) : 3;
  return { url, delayHours };
}

/** Rendez-vous terminés depuis au moins `delayHours` et au plus `delayHours + 48 h` */
export function reviewWindow(now: number, delayHours: number) {
  return { from: new Date(now - (delayHours + REVIEW_WINDOW_HOURS) * 3_600_000), to: new Date(now - delayHours * 3_600_000) };
}
