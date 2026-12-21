import { describe, expect, it } from 'vitest';
import { REVIEW_WINDOW_HOURS, reviewRequestPlan, reviewWindow } from '../src/modules/jobs/review-requests';

describe('demande d’avis après rendez-vous : réglages', () => {
  it('ne fait rien sans lien d’avis Google', () => {
    expect(reviewRequestPlan(undefined)).toBeNull();
    expect(reviewRequestPlan({})).toBeNull();
    expect(reviewRequestPlan({ googleReviewUrl: '   ' })).toBeNull();
  });
  it('refuse un lien qui n’est pas une adresse web', () => {
    expect(reviewRequestPlan({ googleReviewUrl: 'javascript:alert(1)' })).toBeNull();
    expect(reviewRequestPlan({ googleReviewUrl: 'g.page/r/abc/review' })).toBeNull();
  });
  it('est active par défaut avec un lien, délai de 3 h', () => {
    expect(reviewRequestPlan({ googleReviewUrl: 'https://g.page/r/abc/review' })).toEqual({ url: 'https://g.page/r/abc/review', delayHours: 3 });
  });
  it('peut être désactivée', () => {
    expect(reviewRequestPlan({ googleReviewUrl: 'https://g.page/r/abc/review', reviewRequestEnabled: false })).toBeNull();
  });
  it('borne le délai entre 1 h et 72 h et ignore les valeurs invalides', () => {
    const base = { googleReviewUrl: 'https://g.page/r/abc/review' };
    expect(reviewRequestPlan({ ...base, reviewRequestDelayHours: 24 })?.delayHours).toBe(24);
    expect(reviewRequestPlan({ ...base, reviewRequestDelayHours: '6' })?.delayHours).toBe(6);
    expect(reviewRequestPlan({ ...base, reviewRequestDelayHours: 500 })?.delayHours).toBe(72);
    expect(reviewRequestPlan({ ...base, reviewRequestDelayHours: 0 })?.delayHours).toBe(3);
    expect(reviewRequestPlan({ ...base, reviewRequestDelayHours: 'abc' })?.delayHours).toBe(3);
  });
});

describe('demande d’avis : fenêtre d’envoi', () => {
  it('cible les rendez-vous terminés depuis le délai, jusqu’à 48 h de plus', () => {
    const now = Date.UTC(2026, 11, 21, 15, 0, 0);
    const { from, to } = reviewWindow(now, 3);
    expect(to.getTime()).toBe(now - 3 * 3_600_000);
    expect(from.getTime()).toBe(now - (3 + REVIEW_WINDOW_HOURS) * 3_600_000);
    // un rendez-vous fini il y a 2 h n'est pas encore concerné, fini il y a 4 h oui, il y a 4 jours plus
    const ended = (hoursAgo: number) => now - hoursAgo * 3_600_000;
    const inside = (t: number) => t >= from.getTime() && t < to.getTime();
    expect(inside(ended(2))).toBe(false);
    expect(inside(ended(4))).toBe(true);
    expect(inside(ended(96))).toBe(false);
  });
});
