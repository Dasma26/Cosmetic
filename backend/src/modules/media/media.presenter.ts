import type { Media } from '@prisma/client';

export interface StoredVariant {
  size: string;
  format: string;
  key: string;
  url: string;
  width: number;
  height: number;
}

/**
 * Forme publique d'une image, prête pour <picture> / next/image :
 * { url, srcset: { avif, webp }, jpeg, width, height, alt, frame, focal }
 */
export function presentMedia(media: Pick<Media, 'id' | 'variants' | 'alt' | 'frame' | 'focalX' | 'focalY' | 'width' | 'height' | 'status'> | null | undefined) {
  if (!media) return null;
  const variants = (media.variants as unknown as StoredVariant[]) ?? [];
  const byFormat = (format: string) =>
    variants
      .filter((v) => v.format === format)
      .sort((a, b) => a.width - b.width)
      .map((v) => `${v.url} ${v.width}w`)
      .join(', ');
  const pick = (format: string, size: string) => variants.find((v) => v.format === format && v.size === size)?.url;
  const largestWebp = variants.filter((v) => v.format === 'webp').sort((a, b) => b.width - a.width)[0];
  return {
    id: media.id,
    status: media.status,
    url: pick('webp', 'lg') ?? pick('webp', 'md') ?? largestWebp?.url ?? null,
    thumbUrl: pick('webp', 'sm') ?? null,
    jpegUrl: pick('jpeg', 'md') ?? pick('jpeg', 'sm') ?? null,
    srcset: { avif: byFormat('avif'), webp: byFormat('webp') },
    width: largestWebp?.width ?? media.width,
    height: largestWebp?.height ?? media.height,
    alt: media.alt,
    frame: media.frame,
    focal: { x: media.focalX, y: media.focalY },
  };
}

export type PresentedMedia = ReturnType<typeof presentMedia>;
