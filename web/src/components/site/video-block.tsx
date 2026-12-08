'use client';

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Play, X } from 'lucide-react';
import { useI18n } from '@/lib/i18n';
import { cx } from '@/lib/format';
import { parseVideo, type VideoSource } from '@/lib/video';
import { Reveal, SectionTitle } from './parts';

interface Item {
  title?: string;
  caption?: string;
  url?: string;
  posterUrl?: string;
  format?: 'vertical' | 'horizontal';
}

/** Lecteur plein écran (iframe YouTube / Vimeo ou <video>) */
export function Player({ video, item, onClose }: { video: VideoSource; item: Item; onClose: () => void }) {
  const { t } = useI18n();
  const vertical = item.format !== 'horizontal';
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  return (
    <motion.div role="dialog" aria-modal="true" aria-label={item.title || t('Vidéo', 'Video')} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[80] grid place-items-center bg-black/85 p-3 backdrop-blur-sm" onClick={onClose}>
      <button type="button" aria-label={t('Fermer', 'Close')} onClick={onClose} className="absolute right-4 top-4 z-10 grid h-11 w-11 place-items-center rounded-full bg-white/15 text-white transition hover:bg-white/30">
        <X className="h-5 w-5" />
      </button>
      <motion.div initial={{ scale: 0.92, y: 20 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.95, opacity: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 26 }} onClick={(e) => e.stopPropagation()} className={cx('relative w-full overflow-hidden rounded-3xl bg-black shadow-2xl', vertical ? 'max-h-[88dvh] max-w-[min(94vw,calc(88dvh*9/16))] aspect-[9/16]' : 'max-w-4xl aspect-video')}>
        {video.kind === 'file' ? (
          <video src={video.src} controls autoPlay playsInline preload="metadata" poster={item.posterUrl} className="h-full w-full object-contain" />
        ) : (
          <iframe src={video.embedUrl} title={item.title || 'Vidéo'} allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" className="h-full w-full border-0" />
        )}
      </motion.div>
    </motion.div>
  );
}

function VideoCard({ item, index, onPlay }: { item: Item; index: number; onPlay: () => void }) {
  const { t } = useI18n();
  const video = parseVideo(item.url);
  const poster = item.posterUrl || video?.thumb || null;
  const vertical = item.format !== 'horizontal';
  const vref = useRef<HTMLVideoElement>(null);
  if (!video) return null;
  return (
    <Reveal delay={Math.min(index, 5) * 0.07} className={cx('shrink-0 snap-center', vertical ? 'w-[68vw] max-w-[260px] sm:w-[240px]' : 'w-[84vw] max-w-[420px] sm:w-[380px]')}>
      <button
        type="button"
        onClick={onPlay}
        onMouseEnter={() => vref.current?.play().catch(() => undefined)}
        onMouseLeave={() => vref.current?.pause()}
        aria-label={`${t('Lire la vidéo', 'Play video')} : ${item.title ?? ''}`}
        className={cx('group relative block w-full overflow-hidden rounded-3xl bg-soft shadow-md ring-1 ring-line transition hover:-translate-y-1 hover:shadow-xl', vertical ? 'aspect-[9/16]' : 'aspect-video')}
      >
        {poster ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={poster} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105" />
        ) : video.kind === 'file' ? (
          <video ref={vref} src={`${video.src}#t=0.5`} muted loop playsInline preload="metadata" className="absolute inset-0 h-full w-full object-cover" />
        ) : (
          <span className="absolute inset-0 bg-gradient-to-br from-primary/30 to-primary/5" />
        )}
        <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
        <span className="absolute left-1/2 top-1/2 grid h-16 w-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-primary shadow-xl transition group-hover:scale-110">
          <motion.span animate={{ scale: [1, 1.12, 1] }} transition={{ duration: 2.2, repeat: Infinity }} className="grid place-items-center">
            <Play className="ml-1 h-7 w-7 fill-current" />
          </motion.span>
        </span>
        {(item.title || item.caption) && (
          <span className="absolute inset-x-0 bottom-0 p-4 text-left text-white">
            {item.title && <span className="block font-heading text-lg font-semibold leading-snug drop-shadow">{item.title}</span>}
            {item.caption && <span className="mt-0.5 line-clamp-2 block text-sm text-white/85">{item.caption}</span>}
          </span>
        )}
      </button>
    </Reveal>
  );
}

/** Bloc « Vidéos » : défilement horizontal à l'aimant sur mobile, lecteur en fenêtre */
export function VideosBlock({ d }: { d: Record<string, any> }) {
  const items: Item[] = (Array.isArray(d.items) ? d.items : []).filter((i: Item) => parseVideo(i?.url));
  const [current, setCurrent] = useState<number | null>(null);
  if (!items.length) return null;
  const active = current !== null ? items[current] : null;
  const video = active ? parseVideo(active.url) : null;
  return (
    <section className="mx-auto max-w-7xl overflow-hidden px-4 py-14 sm:px-6 sm:py-20">
      {(d.title || d.text) && <SectionTitle eyebrow={typeof d.eyebrow === 'string' ? d.eyebrow : undefined} title={String(d.title ?? '')} text={typeof d.text === 'string' ? d.text : undefined} />}
      <div className="scrollbar-none -mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-4 sm:mx-0 sm:flex-wrap sm:justify-center sm:overflow-visible sm:px-0">
        {items.map((it, i) => (
          <VideoCard key={i} item={it} index={i} onPlay={() => setCurrent(i)} />
        ))}
      </div>
      <AnimatePresence>{active && video && <Player video={video} item={active} onClose={() => setCurrent(null)} />}</AnimatePresence>
    </section>
  );
}

/** Pastille « lecture » animée (onde qui pulse), centrée sur le visuel */
function PlayBadge({ big = false }: { big?: boolean }) {
  return (
    <span className={cx('pointer-events-none absolute left-1/2 top-1/2 grid -translate-x-1/2 -translate-y-1/2 place-items-center', big ? 'h-16 w-16 sm:h-20 sm:w-20' : 'h-14 w-14 sm:h-16 sm:w-16')}>
      <span aria-hidden className="absolute inset-0 animate-ping rounded-full bg-white/45 [animation-duration:2.2s]" />
      <span className="relative grid h-full w-full place-items-center rounded-full bg-white/90 text-primary shadow-xl ring-4 ring-white/30 backdrop-blur-sm transition duration-300 group-hover:scale-110">
        <Play className={cx('ml-1 fill-current', big ? 'h-7 w-7 sm:h-8 sm:w-8' : 'h-6 w-6 sm:h-7 sm:w-7')} />
      </span>
    </span>
  );
}

/**
 * Photo de couverture + vidéo (bandeau d'accueil, rituel…) :
 *  - avec vidéo : la photo sert d'affiche, un bouton ▶ animé ouvre le lecteur plein écran ;
 *  - sans photo : 1re image de la vidéo (fichier) ou miniature YouTube ;
 *  - sans vidéo : simple photo.
 * `className` porte le cadre (ratio, arrondis, ombre).
 */
export function VideoCover({ imageUrl, videoUrl, format, label, className, big = false }: { imageUrl?: string | null; videoUrl?: string | null; format?: string; label?: string; className?: string; big?: boolean }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const video = parseVideo(videoUrl);
  const poster = imageUrl || video?.thumb || null;
  if (!poster && !video) return null;
  const visual = poster ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={poster} alt={video ? '' : label ?? ''} className="absolute inset-0 h-full w-full object-cover transition duration-700 group-hover:scale-[1.03]" />
  ) : video?.kind === 'file' ? (
    <video src={`${video.src}#t=0.5`} muted playsInline preload="metadata" className="absolute inset-0 h-full w-full object-cover" />
  ) : (
    <span className="absolute inset-0 bg-gradient-to-br from-primary/35 to-primary/5" />
  );
  if (!video) return <div className={cx('relative overflow-hidden bg-soft', className)}>{visual}</div>;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`${t('Lire la vidéo', 'Play video')}${label ? ` : ${label}` : ''}`} className={cx('group relative block w-full cursor-pointer overflow-hidden bg-soft', className)}>
        {visual}
        <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent" />
        <PlayBadge big={big} />
        <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-black/55 px-3 py-1 text-[0.72rem] font-medium text-white backdrop-blur-sm sm:bottom-4 sm:left-4 sm:text-xs">
          <Play className="h-3 w-3 fill-current" />
          {t('Regarder la vidéo', 'Watch the video')}
        </span>
      </button>
      <AnimatePresence>{open && <Player video={video} item={{ title: label, format: format === 'horizontal' ? 'horizontal' : 'vertical', posterUrl: poster ?? undefined }} onClose={() => setOpen(false)} />}</AnimatePresence>
    </>
  );
}
