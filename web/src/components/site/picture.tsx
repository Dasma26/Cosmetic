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
  /**
   * « cover » (défaut) remplit le cadre en rognant ; « contain » montre toujours la photo entière,
   * posée sur un fond flou issu de la photo elle-même (aucun produit coupé, quel que soit le format).
   */
  fit?: 'cover' | 'contain';
  style?: CSSProperties;
}

/** Image optimisée : AVIF / WebP en priorité, JPEG de repli, point focal respecté. */
export function Picture({ image, alt, className, sizes = '(min-width:1024px) 33vw, 50vw', priority, framed, fit = 'cover', style }: PictureProps) {
  const { L } = useI18n();
  if (!image?.url) return <div className={cx('bg-soft', className)} aria-hidden />;
  const text = alt ?? (L(image.alt) || '');
  const pos = image.focal ? `${Math.round(image.focal.x * 100)}% ${Math.round(image.focal.y * 100)}%` : undefined;
  const contain = fit === 'contain' && !framed;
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
        className={cx('h-full w-full', contain ? 'relative object-contain' : 'object-cover', !framed && !contain && className)}
        style={{ objectPosition: contain ? undefined : pos, ...(framed || contain ? undefined : style) }}
      />
    </picture>
  );
  if (contain) {
    return (
      <div className={cx('overflow-hidden bg-soft', !/\b(absolute|fixed)\b/.test(className ?? '') && 'relative', className)} style={style}>
        {/* fond flou : même photo, très agrandie, pour combler les marges sans bande blanche */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={image.thumbUrl ?? image.jpegUrl ?? image.url} alt="" aria-hidden loading="lazy" decoding="async" className="absolute inset-0 h-full w-full scale-125 object-cover opacity-80 blur-2xl" />
        {img}
      </div>
    );
  }
  if (!framed) return img;
  return (
    <div className={cx('overflow-hidden', frameClass(image.frame), className)} style={style}>
      {img}
    </div>
  );
}
