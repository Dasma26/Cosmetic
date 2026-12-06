export const FRAMES = ['ARCH', 'ROUNDED', 'CIRCLE', 'OFFSET_BORDER', 'POLAROID', 'BLUSH_LEAVES', 'NONE'] as const;
export type Frame = (typeof FRAMES)[number];

export const frameLabel = (frame: string, t: (fr: string, en: string) => string): string =>
  ({
    ARCH: t('Arche', 'Arch'),
    ROUNDED: t('Coins arrondis', 'Rounded'),
    CIRCLE: t('Cercle', 'Circle'),
    OFFSET_BORDER: t('Bordure décalée', 'Offset border'),
    POLAROID: t('Polaroid', 'Polaroid'),
    BLUSH_LEAVES: t('Feuillage rosé', 'Blush leaves'),
    NONE: t('Sans cadre', 'No frame'),
  })[frame] ?? frame;

/** Classes CSS d'aperçu du cadre (miniature de l'admin) */
export const frameClass = (frame: string): string =>
  ({
    ARCH: 'rounded-t-[999px] rounded-b-xl',
    ROUNDED: 'rounded-3xl',
    CIRCLE: 'rounded-full',
    OFFSET_BORDER: 'rounded-xl outline outline-2 outline-offset-4 outline-primary/50',
    POLAROID: 'rounded-md border-[6px] border-b-[18px] border-white shadow-md',
    BLUSH_LEAVES: 'rounded-[2rem] ring-4 ring-primary/25',
    NONE: 'rounded-none',
  })[frame] ?? 'rounded-2xl';
