'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import { ArrowRight, CalendarHeart, Quote, Star } from 'lucide-react';
import { useI18n } from '@/lib/i18n';
import { cx } from '@/lib/format';
import { useSite } from '@/lib/theme';
import type { FaqItem, GalleryEntry, PageBlock, PublicService } from '@/lib/shop-types';
import type { ProductCard } from '@/lib/types';
import { NewsletterForm } from './newsletter-form';
import { ProductCardView, Stars } from './product-card';
import { VideosBlock } from './video-block';
import { Picture } from './picture';
import type { MediaImage } from '@/lib/types';
import { ContactForm, FaqAccordion, GalleryGrid, IconByName, Reveal, SafeHtml, SectionTitle, ServiceCard } from './parts';

type Data = Record<string, any>;
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

function CtaLink({ cta, variant = 'primary', className }: { cta?: { label?: string; href?: string }; variant?: 'primary' | 'outline' | 'light'; className?: string }) {
  if (!cta?.label || !cta.href) return null;
  const cls = cx('btn', variant === 'primary' && 'btn-primary', variant === 'outline' && 'btn-outline', variant === 'light' && 'bg-canvas text-primary hover:opacity-90', className);
  return /^https?:/.test(cta.href) ? (
    <a href={cta.href} className={cls} target="_blank" rel="noopener noreferrer">
      {cta.label}
      <ArrowRight className="h-4 w-4" />
    </a>
  ) : (
    <Link href={cta.href} className={cls}>
      {cta.label}
      <ArrowRight className="h-4 w-4" />
    </Link>
  );
}

const Wrap = ({ children, className, id }: { children: React.ReactNode; className?: string; id?: string }) => (
  <section id={id} className={cx('mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20', className)}>
    {children}
  </section>
);

function Hero({ d }: { d: Data }) {
  const { t } = useI18n();
  const site = useSite();
  const booking = site?.tenant.modules.booking !== false;
  return (
    <section className="relative overflow-hidden bg-gradient-to-b from-surface to-canvas">
      <motion.div className="pointer-events-none absolute -left-24 top-10 h-72 w-72 rounded-full bg-primary/15 blur-3xl" animate={{ x: [0, 30, 0], y: [0, 20, 0] }} transition={{ duration: 12, repeat: Infinity }} />
      <motion.div className="pointer-events-none absolute -right-20 bottom-0 h-80 w-80 rounded-full bg-primary/10 blur-3xl" animate={{ x: [0, -30, 0], y: [0, -20, 0] }} transition={{ duration: 15, repeat: Infinity }} />
      <div className={cx('relative mx-auto grid max-w-7xl items-center gap-10 px-4 py-14 sm:px-6 sm:py-20 lg:py-28', d.imageUrl && 'lg:grid-cols-2')}>
        <div className={cx(!d.imageUrl && 'mx-auto max-w-3xl text-center')}>
          {d.tagline && (
            <motion.p initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="mb-4 text-xs font-semibold uppercase tracking-[0.3em] text-primary">
              {str(d.tagline)}
            </motion.p>
          )}
          <motion.h1 initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08, duration: 0.6 }} className="font-heading text-4xl font-semibold leading-[1.1] sm:text-5xl lg:text-6xl">
            {str(d.title)}
          </motion.h1>
          {d.text && (
            <motion.p initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.18 }} className={cx('mt-5 text-lg leading-relaxed text-muted', !d.imageUrl && 'mx-auto max-w-xl')}>
              {str(d.text)}
            </motion.p>
          )}
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.28 }} className={cx('mt-8 flex flex-wrap gap-3', !d.imageUrl && 'justify-center')}>
            <CtaLink cta={d.cta} />
            {booking && (
              <Link href="/rendez-vous" className="btn btn-outline">
                <CalendarHeart className="h-4 w-4" />
                {t('Prendre rendez-vous', 'Book an appointment')}
              </Link>
            )}
          </motion.div>
        </div>
        {d.imageUrl && (
          <motion.div initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.15, duration: 0.7 }} className="relative mx-auto w-full max-w-md lg:max-w-none">
            <div className="aspect-[4/5] overflow-hidden rounded-t-[999px] rounded-b-[2rem] bg-soft shadow-2xl">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={str(d.imageUrl)} alt={str(d.title)} className="h-full w-full object-cover" />
            </div>
            <div className="absolute -bottom-3 -left-3 -z-10 h-full w-full rounded-t-[999px] rounded-b-[2rem] border-2 border-primary/30" />
          </motion.div>
        )}
      </div>
    </section>
  );
}

function Benefits({ d }: { d: Data }) {
  const items: Data[] = d.items ?? [];
  return (
    <Wrap className="!py-10 sm:!py-14">
      <div className="grid gap-4 sm:grid-cols-3">
        {items.map((it, i) => {
          // Une photo choisie dans l'admin prime ; sinon la photo liée à la carte ; sinon l'icône seule
          const fy = typeof it.focalY === 'number' ? Math.min(1, Math.max(0, it.focalY)) : 0.5;
          const photo = (it.imageUrl ? ({ url: str(it.imageUrl), focal: { x: 0.5, y: fy } } as unknown as MediaImage) : (it.media as MediaImage | null | undefined)) ?? null;
          return (
            <Reveal key={i} delay={i * 0.08}>
              {photo ? (
                <article className="group relative isolate aspect-[100/78] overflow-hidden rounded-[1.75rem] bg-soft shadow-[0_18px_40px_-22px_rgba(90,50,52,0.55)] sm:aspect-[4/5]">
                  <Picture image={photo} alt={str(it.title)} className="absolute inset-0 -z-10 transition-transform duration-[900ms] ease-out group-hover:scale-[1.06]" sizes="(min-width:640px) 33vw, 100vw" />
                  <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-[#3a2022]/85 via-[#3a2022]/30 to-transparent to-60%" />
                  <span className="absolute left-5 top-5 grid h-12 w-12 place-items-center rounded-full bg-white/80 text-primary shadow-sm ring-1 ring-white/60 backdrop-blur-md transition-transform duration-500 group-hover:rotate-[8deg] group-hover:scale-110">
                    <IconByName name={it.icon} className="h-5 w-5" />
                  </span>
                  <div className="absolute inset-x-0 bottom-0 p-6 text-left">
                    <span aria-hidden className="mb-3 block h-0.5 w-7 rounded-full bg-white/90 transition-all duration-500 group-hover:w-12" />
                    <h3 className="font-heading text-2xl font-semibold text-white">{str(it.title)}</h3>
                    <p className="mt-1.5 text-sm leading-snug text-white/90">{str(it.text)}</p>
                  </div>
                </article>
              ) : (
                <div className="card card-hover h-full p-6 text-center">
                  <span className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-full bg-soft text-primary">
                    <IconByName name={it.icon} className="h-6 w-6" />
                  </span>
                  <h3 className="font-heading text-xl font-semibold">{str(it.title)}</h3>
                  <p className="mt-2 text-sm text-muted">{str(it.text)}</p>
                </div>
              )}
            </Reveal>
          );
        })}
      </div>
    </Wrap>
  );
}

function Collection({ d }: { d: Data }) {
  const { t } = useI18n();
  const products: ProductCard[] = d.products ?? [];
  if (!products.length) return null;
  return (
    <Wrap>
      <SectionTitle title={str(d.title) || t('Notre collection', 'Our collection')} />
      <div className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-4 scrollbar-none sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-3">
        {products.map((p, i) => (
          <div key={p.id} className="w-[calc((100%-1rem)/2.3)] shrink-0 snap-start sm:w-auto">
            <ProductCardView product={p} index={i} instant />
          </div>
        ))}
      </div>
      <Reveal className="mt-8 text-center">
        <Link href="/boutique" className="btn btn-outline">
          {t('Voir toute la boutique', 'View the whole shop')}
          <ArrowRight className="h-4 w-4" />
        </Link>
      </Reveal>
    </Wrap>
  );
}

function Ritual({ d }: { d: Data }) {
  const highlights: Data[] = d.highlights ?? [];
  return (
    <section className="bg-surface">
      <Wrap className={cx('grid items-center gap-10', d.imageUrl && 'lg:grid-cols-2')}>
        {d.imageUrl && (
          <Reveal>
            <div className="relative mx-auto max-w-md">
              <div className="aspect-[4/5] overflow-hidden rounded-[2rem] bg-soft shadow-xl">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={str(d.imageUrl)} alt="" className="h-full w-full object-cover" loading="lazy" />
              </div>
              <div className="absolute -right-3 -top-3 -z-10 h-full w-full rounded-[2rem] border-2 border-primary/30" />
            </div>
          </Reveal>
        )}
        <Reveal delay={0.1} className={cx(!d.imageUrl && 'mx-auto max-w-3xl text-center')}>
          <h2 className="font-heading text-3xl font-semibold leading-tight sm:text-4xl">{str(d.title)}</h2>
          <p className="mt-4 text-lg leading-relaxed text-muted">{str(d.text)}</p>
          <ul className={cx('mt-6 flex flex-wrap gap-3', !d.imageUrl && 'justify-center')}>
            {highlights.map((h, i) => (
              <li key={i} className="inline-flex items-center gap-2 rounded-full border border-line bg-canvas px-4 py-2 text-sm font-medium">
                <IconByName name={h.icon} className="h-4 w-4 text-primary" />
                {str(h.label)}
              </li>
            ))}
          </ul>
          <div className="mt-7">
            <CtaLink cta={d.cta} variant="outline" />
          </div>
        </Reveal>
      </Wrap>
    </section>
  );
}

function Services({ d }: { d: Data }) {
  const services: PublicService[] = d.services ?? [];
  if (!services.length) return null;
  return (
    <Wrap>
      <SectionTitle title={str(d.title)} />
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {services.slice(0, 6).map((s, i) => (
          <ServiceCard key={s.id} service={s} index={i} />
        ))}
      </div>
      <Reveal className="mt-8 text-center">
        <CtaLink cta={d.cta} />
      </Reveal>
    </Wrap>
  );
}

function NewsletterBlock({ d }: { d: Data }) {
  return (
    <section className="px-4 py-10 sm:px-6">
      <Reveal>
        <div className="relative mx-auto max-w-5xl overflow-hidden rounded-[2rem] bg-primary px-6 py-12 text-center text-on-primary sm:px-12">
          <motion.div className="absolute -left-10 -top-10 h-48 w-48 rounded-full bg-white/10 blur-2xl" animate={{ scale: [1, 1.2, 1] }} transition={{ duration: 8, repeat: Infinity }} />
          <div className="relative mx-auto max-w-xl">
            <h2 className="font-heading text-3xl font-semibold">{str(d.title)}</h2>
            <p className="mb-6 mt-3 opacity-90">{str(d.text)}</p>
            <NewsletterForm tone="primary" />
          </div>
        </div>
      </Reveal>
    </section>
  );
}

function Reassurance({ d }: { d: Data }) {
  const items: Data[] = d.items ?? [];
  return (
    <Wrap className="!py-8 sm:!py-12">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {items.map((it, i) => (
          <Reveal key={i} delay={i * 0.06}>
            <div className="flex flex-col items-center gap-2 text-center sm:flex-row sm:text-left">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-soft text-primary">
                <IconByName name={it.icon} className="h-5 w-5" />
              </span>
              <span className="text-sm font-medium">{str(it.label)}</span>
            </div>
          </Reveal>
        ))}
      </div>
    </Wrap>
  );
}

function RichText({ d }: { d: Data }) {
  return (
    <Wrap className="max-w-3xl !py-10 sm:!py-14">
      {d.title && (
        <Reveal>
          <h2 className="mb-6 font-heading text-3xl font-semibold">{str(d.title)}</h2>
        </Reveal>
      )}
      <Reveal>
        <SafeHtml html={str(d.html)} />
      </Reveal>
    </Wrap>
  );
}

function ImageBlock({ d }: { d: Data }) {
  if (!d.imageUrl) return null;
  return (
    <Wrap className="max-w-4xl !py-8">
      <Reveal>
        <figure>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={str(d.imageUrl)} alt={str(d.caption)} className="w-full rounded-[1.5rem] object-cover" loading="lazy" />
          {d.caption && <figcaption className="mt-3 text-center text-sm text-muted">{str(d.caption)}</figcaption>}
        </figure>
      </Reveal>
    </Wrap>
  );
}

function GalleryBlock({ d }: { d: Data }) {
  const { t } = useI18n();
  const items: GalleryEntry[] = d.items ?? [];
  if (!items.length) return null;
  return (
    <Wrap>
      <SectionTitle title={str(d.title) || t('Nos réalisations', 'Our work')} />
      <GalleryGrid items={items} />
      <Reveal className="mt-8 text-center">
        <Link href="/galerie" className="btn btn-outline">
          {t('Voir toute la galerie', 'See the full gallery')}
          <ArrowRight className="h-4 w-4" />
        </Link>
      </Reveal>
    </Wrap>
  );
}

function FaqBlock({ d }: { d: Data }) {
  const items: FaqItem[] = d.items ?? [];
  if (!items.length) return null;
  return (
    <Wrap className="max-w-3xl">
      <SectionTitle title={str(d.title) || 'FAQ'} />
      <FaqAccordion items={items} />
    </Wrap>
  );
}

function Testimonials({ d }: { d: Data }) {
  const items: Data[] = d.items ?? [];
  if (!items.length) return null;
  return (
    <section className="bg-surface">
      <Wrap>
        <SectionTitle title={str(d.title)} />
        <div className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-4 scrollbar-none sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-3">
          {items.map((it, i) => (
            <Reveal key={it.id ?? i} delay={Math.min(i, 5) * 0.06} className="w-[82%] shrink-0 snap-start sm:w-auto">
              <figure className="card relative flex h-full flex-col p-6">
                <Quote className="absolute right-5 top-5 h-8 w-8 text-primary/15" />
                {typeof it.rating === 'number' && <Stars value={it.rating} />}
                <blockquote className="mt-3 flex-1 text-[0.95rem] leading-relaxed">{str(it.body) || str(it.text)}</blockquote>
                <figcaption className="mt-4 flex items-center gap-2 text-sm">
                  <span className="grid h-8 w-8 place-items-center rounded-full bg-soft text-xs font-semibold text-primary">{(str(it.author) || str(it.name) || '?')[0]}</span>
                  <span className="font-medium">{str(it.author) || str(it.name)}</span>
                  {it.verifiedPurchase && <Star className="h-3.5 w-3.5 fill-primary text-primary" />}
                </figcaption>
              </figure>
            </Reveal>
          ))}
        </div>
      </Wrap>
    </section>
  );
}

function CtaBlock({ d }: { d: Data }) {
  return (
    <Wrap className="!py-10">
      <Reveal>
        <div className="card-soft flex flex-col items-center gap-5 px-6 py-12 text-center">
          <h2 className="max-w-2xl font-heading text-3xl font-semibold">{str(d.title)}</h2>
          {d.text && <p className="max-w-xl text-muted">{str(d.text)}</p>}
          <CtaLink cta={d.cta} />
        </div>
      </Reveal>
    </Wrap>
  );
}

function ContactBlock({ d }: { d: Data }) {
  return (
    <Wrap className="max-w-3xl">
      <SectionTitle title={str(d.title)} text={str(d.text)} />
      <ContactForm />
    </Wrap>
  );
}

/** Affiche une liste de blocs de page, dans l'ordre défini dans l'administration. */
export function BlockRenderer({ blocks }: { blocks: PageBlock[] }) {
  return (
    <>
      {blocks.map((b) => {
        const d = b.data ?? {};
        switch (b.type) {
          case 'hero':
            return <Hero key={b.id} d={d} />;
          case 'benefits':
            return <Benefits key={b.id} d={d} />;
          case 'collection':
            return <Collection key={b.id} d={d} />;
          case 'ritual':
            return <Ritual key={b.id} d={d} />;
          case 'services':
            return <Services key={b.id} d={d} />;
          case 'newsletter':
            return <NewsletterBlock key={b.id} d={d} />;
          case 'reassurance':
            return <Reassurance key={b.id} d={d} />;
          case 'richText':
            return <RichText key={b.id} d={d} />;
          case 'image':
            return <ImageBlock key={b.id} d={d} />;
          case 'gallery':
            return <GalleryBlock key={b.id} d={d} />;
          case 'faq':
            return <FaqBlock key={b.id} d={d} />;
          case 'testimonials':
            return <Testimonials key={b.id} d={d} />;
          case 'videos':
            return <VideosBlock key={b.id} d={d} />;
          case 'cta':
            return <CtaBlock key={b.id} d={d} />;
          case 'contact':
            return <ContactBlock key={b.id} d={d} />;
          default:
            return null;
        }
      })}
    </>
  );
}
