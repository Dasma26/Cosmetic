/**
 * Visuels de marque livrés avec le site (dossier public/brand).
 *
 * Ils servent de repli tant qu'aucun logo n'est téléversé dans Réglages → Apparence.
 * Plateforme multi-boutiques : pour une autre marque, remplacez les trois images
 * de public/brand, ou désactivez le repli avec NEXT_PUBLIC_DEFAULT_LOGO=none.
 */
const off = process.env.NEXT_PUBLIC_DEFAULT_LOGO === 'none';

/** Logo complet, encre rosée, fond transparent (thème clair) */
export const DEFAULT_LOGO: string | undefined = off ? undefined : '/brand/logo.png';
/** Logo complet, version claire pour le thème sombre */
export const DEFAULT_LOGO_DARK: string | undefined = off ? undefined : '/brand/logo-dark.png';
/** Pictogramme seul (la vague), en blanc : icône de l'application installée */
export const DEFAULT_MARK: string | undefined = off ? undefined : '/brand/wave-white.png';
