'use client';

import type { CSSProperties } from 'react';
import { frameClass } from '@/components/admin/frames';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import type { MediaImage } from '@/lib/types';

interface PictureProps {
  image: MediaImage | null | undefined;
  alt?: string;
  className?: string;
  sizes?: string;
  priority?: boolean;
  /** Applique le cadre choisi dans le studio photo (arche, polaroid…) */
  framed?: boolean;
  style?: CSSProperties;
}

/** Image optimisée : AVIF / WebP en priorité, JPEG de repli, point focal respecté. */
export function Picture({ image, alt, className, sizes = '(min-width:1024px) 33vw, 50vw', priority, framed, style }: PictureProps) {
  const { L } = useI18n();
  if (!image?.url) return <div className={cx('bg-soft', className)} aria-hidden />;
  const text = alt ?? (L(image.alt) || '');
  const pos = image.focal ? `${Math.round(image.focal.x * 100)}% ${Math.round(image.focal.y * 100)}%` : undefined;
  const img = (
    <picture>
      {image.srcset?.avif && <source type="image/avif" srcSet={image.srcset.avif} sizes={sizes} />}
      {image.srcset?.webp && <source type="image/webp" srcSet={image.srcset.webp} sizes={sizes} />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={image.jpegUrl ?? image.url}
        alt={text}
        width={image.width ?? undefined}
        height={image.height ?? undefined}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        className={cx('h-full w-full object-cover', !framed && className)}
        style={{ objectPosition: pos, ...(framed ? undefined : style) }}
      />
    </picture>
  );
  if (!framed) return img;
  return (
    <div className={cx('overflow-hidden', frameClass(image.frame), className)} style={style}>
      {img}
    </div>
  );
}
