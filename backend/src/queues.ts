export const QUEUE_NOTIFICATIONS = 'notifications';
export const QUEUE_MEDIA = 'media';
export const QUEUE_MAINTENANCE = 'maintenance';

/** Nouvelles tentatives avec attente exponentielle (e-mails, push, traitement d'images) */
export const DEFAULT_JOB_OPTIONS = {
  attempts: 5,
  backoff: { type: 'exponential' as const, delay: 10_000 },
  removeOnComplete: 1000,
  removeOnFail: 5000,
};
