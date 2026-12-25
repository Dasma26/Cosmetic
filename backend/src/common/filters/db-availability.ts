/**
 * Erreurs Prisma « passagères » : la base est injoignable, endormie, saturée ou a coupé la connexion.
 * Le visiteur reçoit alors un 503 (le site réessaie tout seul quelques secondes) au lieu d'un 500 définitif.
 */
const TRANSIENT_CODES = new Set(['P1001', 'P1002', 'P1008', 'P1011', 'P1017', 'P2024']);

export const isTransientDbCode = (code?: string | null): boolean => !!code && TRANSIENT_CODES.has(code);

export const DB_UNAVAILABLE_MESSAGE = 'Service momentanément indisponible. Réessayez dans quelques minutes.';
