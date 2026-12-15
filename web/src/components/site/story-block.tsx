'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import { ArrowRight, Quote } from 'lucide-react';
import { cx } from '@/lib/format';
import { IconByName, Reveal } from './parts';

type Data = Record<string, any>;
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const paragraphs = (v: unknown) => str(v).split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);

function Button({ cta, outline }: { cta?: { label?: string; href?: string }; outline?: boolean }) {
  if (!cta?.label || !cta.href) return null;
  return (
    <Link href={cta.href} className={cx('btn group', outline ? 'btn-outline' : 'btn-primary')}>
      {cta.label}
      <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
    </Link>
  );
}

/** « Notre histoire » : introduction, points forts, frise de chapitres, citation et conclusion */
export function StoryBlock({ d }: { d: Data }) {
  const facts: Data[] = d.facts ?? [];
  const chapters: Data[] = d.chapters ?? [];
  const closing = paragraphs(d.closingText);

  return (
    <div className="overflow-hidden">
      {/* Introduction */}
      <section className="bg-gradient-to-b from-surface to-canvas px-4 pb-8 pt-10 text-center sm:pb-12 sm:pt-16">
        <Reveal className="mx-auto max-w-3xl">
          {d.eyebrow && <p className="text-[0.65rem] font-semibold uppercase tracking-[0.28em] text-primary sm:text-xs">{str(d.eyebrow)}</p>}
          {d.title && <h2 className="mt-2 font-heading text-[1.7rem] font-semibold leading-tight sm:text-5xl">{str(d.title)}</h2>}
          <span aria-hidden className="mx-auto mt-4 block h-px w-16 bg-primary/60" />
          {d.intro && <p className="mt-5 text-[0.95rem] leading-relaxed text-muted sm:text-lg">{str(d.intro)}</p>}
        </Reveal>
      </section>

      {/* Points forts */}
      {facts.length > 0 && (
        <section className="mx-auto max-w-5xl px-4 sm:px-6">
          <div className="grid grid-cols-3 divide-x divide-line rounded-3xl border border-line bg-surface px-1 py-4 shadow-sm sm:px-4 sm:py-6">
            {facts.map((f, i) => (
              <Reveal key={i} delay={i * 0.08} instant className="flex flex-col items-center gap-1.5 px-1.5 text-center sm:px-4">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-primary text-on-primary shadow-sm sm:h-12 sm:w-12">
                  <IconByName name={f.icon} className="h-4 w-4 sm:h-5 sm:w-5" />
                </span>
                <h3 className="font-sans text-[0.7rem] font-bold uppercase tracking-wide sm:text-sm">{str(f.title)}</h3>
                <p className="text-[0.66rem] leading-tight text-muted sm:text-sm sm:leading-snug">{str(f.text)}</p>
              </Reveal>
            ))}
          </div>
        </section>
      )}

      {/* Frise des chapitres */}
      {chapters.length > 0 && (
        <section className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-16">
          <ol className="relative space-y-6 sm:space-y-10">
            <motion.span aria-hidden initial={{ scaleY: 0 }} whileInView={{ scaleY: 1 }} viewport={{ once: true }} transition={{ duration: 1.4, ease: 'easeOut' }} className="absolute bottom-0 left-5 top-0 w-px origin-top bg-gradient-to-b from-primary/70 via-line to-primary/70 md:left-1/2" />
            {chapters.map((c, i) => {
              const right = i % 2 === 1;
              const text = paragraphs(c.text);
              return (
                <motion.li key={i} initial={{ opacity: 0, y: 28 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-60px' }} transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }} className="relative grid grid-cols-[2.5rem_minmax(0,1fr)] gap-3 md:grid-cols-[minmax(0,1fr)_3rem_minmax(0,1fr)] md:gap-8">
                  <span className="relative z-10 col-start-1 row-start-1 grid h-10 w-10 place-items-center rounded-full bg-primary text-on-primary shadow-md ring-4 ring-canvas md:col-start-2 md:h-12 md:w-12">
                    <IconByName name={c.icon} className="h-4 w-4 md:h-5 md:w-5" />
                  </span>
                  <article className={cx('card col-start-2 row-start-1 min-w-0 overflow-hidden p-4 transition-shadow hover:shadow-lg sm:p-6', right ? 'md:col-start-3' : 'md:col-start-1')}>
                    {c.imageUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={str(c.imageUrl)} alt={str(c.title)} loading="lazy" className="-mx-4 -mt-4 mb-4 aspect-[16/9] w-[calc(100%+2rem)] max-w-none object-cover sm:-mx-6 sm:-mt-6 sm:w-[calc(100%+3rem)]" />
                    )}
                    <p className="flex items-center gap-2 text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-primary sm:text-xs">
                      <span className="tabular-nums">{String(i + 1).padStart(2, '0')}</span>
                      <span aria-hidden className="h-px w-5 bg-primary/50" />
                      {str(c.kicker)}
                    </p>
                    <h3 className="mt-1.5 font-heading text-xl font-semibold leading-snug sm:text-2xl">{str(c.title)}</h3>
                    <div className="mt-3 space-y-3 text-[0.9rem] leading-relaxed text-muted sm:text-[0.95rem]">
                      {text.map((p, k) => (
                        <p key={k}>{p}</p>
                      ))}
                    </div>
                  </article>
                  <span aria-hidden className={cx('pointer-events-none hidden select-none items-start font-heading text-[7rem] font-semibold leading-none text-primary/10 md:row-start-1 md:flex', right ? 'md:col-start-1 md:justify-end' : 'md:col-start-3')}>
                    {String(i + 1).padStart(2, '0')}
                  </span>
                </motion.li>
              );
            })}
          </ol>
        </section>
      )}

      {/* Citation */}
      {d.quote && (
        <section className="mx-auto max-w-5xl px-4 sm:px-6">
          <Reveal>
            <figure className="relative overflow-hidden rounded-3xl bg-primary px-6 py-10 text-center text-on-primary shadow-lg sm:px-14 sm:py-14">
              <Quote aria-hidden className="absolute -left-3 -top-3 h-16 w-16 rotate-180 opacity-[0.08] sm:h-36 sm:w-36 sm:opacity-10" />
              <Quote aria-hidden className="absolute -bottom-3 -right-3 h-16 w-16 opacity-[0.08] sm:h-36 sm:w-36 sm:opacity-10" />
              <motion.span aria-hidden className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/10 blur-2xl" animate={{ scale: [1, 1.25, 1], opacity: [0.5, 0.9, 0.5] }} transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }} />
              <blockquote className="relative mx-auto max-w-2xl font-heading text-[1.2rem] font-medium italic leading-snug sm:text-3xl">« {str(d.quote)} »</blockquote>
              {d.quoteAuthor && <figcaption className="relative mt-5 text-[0.7rem] font-semibold uppercase tracking-[0.25em] opacity-90 sm:text-xs">— {str(d.quoteAuthor)}</figcaption>}
            </figure>
          </Reveal>
        </section>
      )}

      {/* Conclusion */}
      {(d.closingTitle || closing.length > 0) && (
        <section className="mx-auto max-w-3xl px-4 py-10 text-center sm:px-6 sm:py-16">
          <Reveal>
            {d.closingTitle && <h3 className="font-heading text-2xl font-semibold sm:text-4xl">{str(d.closingTitle)}</h3>}
            <div className="mt-4 space-y-3 text-[0.92rem] leading-relaxed text-muted sm:text-base">
              {closing.map((p, k) => (
                <p key={k}>{p}</p>
              ))}
            </div>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <Button cta={d.cta} />
              <Button cta={d.cta2} outline />
            </div>
          </Reveal>
        </section>
      )}
    </div>
  );
}
