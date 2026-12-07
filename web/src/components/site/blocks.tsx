'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import { ArrowRight, CalendarHeart, Mail, Quote, Star } from 'lucide-react';
import { useI18n } from '@/lib/i18n';
import { cx } from '@/lib/format';
import { useSite } from '@/lib/theme';
import type { FaqItem, GalleryEntry, PageBlock, PublicService } from '@/lib/shop-types';
import type { ProductCard } from '@/lib/types';
import { NewsletterForm } from './newsletter-form';
import { ProductCardView, Stars } from './product-card';
import { VideosBlock } from './video-block';
import { Picture } from './picture';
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
  <section id={id} className={cx('mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-10', className)}>
    {children}
  </section>
);

/** Photos de plusieurs produits côte à côte : montre toute la gamme dès le haut de page */
function Showcase({ products }: { products: ProductCard[] }) {
  const list = products.filter((p) => p.image).slice(0, 4);
  if (!list.length) return null;
  const tilt = [-4, 2, -2, 4];
  return (
    <div className="relative mx-auto flex w-full max-w-md items-end justify-center py-2 lg:max-w-none">
      <div aria-hidden className="absolute inset-x-2 inset-y-0 -z-10 rounded-[2rem] bg-primary/10 lg:rounded-l-[7rem]" />
      {list.map((p, i) => (
        <motion.div
          key={p.id}
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 + i * 0.08, duration: 0.5 }}
          className="relative -ml-3 w-[24%] shrink-0 first:ml-0"
          style={{ rotate: `${tilt[i]}deg`, marginTop: i % 2 ? 14 : 0, zIndex: i % 2 ? 1 : 2 }}
        >
          <Link href={`/boutique/${p.slug}`} className="block overflow-hidden rounded-xl shadow-lg ring-2 ring-canvas transition hover:scale-105 sm:rounded-2xl" aria-label={String(p.name?.fr ?? '')}>
            <Picture image={p.image} alt="" className="aspect-[4/5] w-full" sizes="(min-width:1024px) 14vw, 24vw" />
          </Link>
        </motion.div>
      ))}
    </div>
  );
}

function Hero({ d, products }: { d: Data; products: ProductCard[] }) {
  const { t } = useI18n();
  const site = useSite();
  const booking = site?.tenant.modules.booking !== false;
  const hasPhoto = !!d.imageUrl;
  const hasVisual = hasPhoto || products.some((p) => p.image);
  const btn = '!px-4 !py-2.5 text-[0.78rem] uppercase tracking-wide sm:!px-6 sm:!py-3 sm:text-sm';
  return (
    <section className="relative overflow-hidden bg-gradient-to-br from-soft via-surface to-canvas">
      <motion.div className="pointer-events-none absolute -right-24 -top-16 hidden h-80 w-80 rounded-full bg-primary/15 blur-3xl sm:block" animate={{ x: [0, -24, 0], y: [0, 16, 0] }} transition={{ duration: 14, repeat: Infinity }} />
      <div className={cx('relative mx-auto grid max-w-7xl items-center gap-3 px-4 py-4 sm:gap-6 sm:px-6 sm:py-8 lg:py-12', hasVisual && 'lg:grid-cols-[1.05fr_1fr] lg:gap-10')}>
        <div className={cx(!hasVisual && 'mx-auto max-w-3xl text-center')}>
          <motion.h1 initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }} className="font-heading text-[1.9rem] font-semibold leading-[1.08] sm:text-5xl lg:text-6xl">
            {str(d.title)}
          </motion.h1>
          {d.tagline && (
            <motion.p initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }} className="mt-1 font-heading text-[1.05rem] italic leading-snug text-primary sm:mt-3 sm:text-2xl lg:text-3xl">
              {str(d.tagline)}
            </motion.p>
          )}
          <span aria-hidden className={cx('my-2.5 block h-0.5 w-12 rounded-full bg-primary sm:my-4 sm:w-20', !hasVisual && 'mx-auto')} />
          {d.text && (
            <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.16 }} className={cx('max-w-md text-[0.85rem] leading-snug text-muted sm:text-base lg:text-lg', !hasVisual && 'mx-auto')}>
              {str(d.text)}
            </motion.p>
          )}
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.24 }} className={cx('mt-3 flex flex-wrap gap-2 sm:mt-6 sm:gap-3', !hasVisual && 'justify-center')}>
            <CtaLink cta={d.cta} className={btn} />
            {booking && (
              <Link href="/rendez-vous" className={cx('btn btn-outline', btn)}>
                <CalendarHeart className="h-4 w-4" />
                {t('Rendez-vous', 'Book')}
              </Link>
            )}
          </motion.div>
        </div>
        {hasPhoto ? (
          <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.12, duration: 0.6 }} className="relative mx-auto w-full max-w-[18rem] sm:max-w-md lg:max-w-none">
            <div className="aspect-[5/4] overflow-hidden rounded-[2rem] bg-soft shadow-xl lg:aspect-[6/5] lg:rounded-l-[9rem] lg:rounded-r-[2rem]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={str(d.imageUrl)} alt={str(d.title)} className="h-full w-full object-cover" />
            </div>
          </motion.div>
        ) : (
          <Showcase products={products} />
        )}
      </div>
    </section>
  );
}

/** Bandeau Hydrater / Nourrir / Sublimer : pastille pleine + titre en capitales + phrase, sur une seule ligne */
function Benefits({ d }: { d: Data }) {
  const items: Data[] = d.items ?? [];
  if (!items.length) return null;
  return (
    <section className="border-y border-line/70 bg-surface">
      <div className="mx-auto grid max-w-7xl grid-cols-3 divide-x divide-line px-1 py-3 sm:px-6 sm:py-5">
        {items.map((it, i) => (
          <Reveal key={i} instant className="flex flex-col items-center gap-1.5 px-1.5 text-center sm:flex-row sm:gap-4 sm:px-6 sm:text-left">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary text-on-primary shadow-sm sm:h-14 sm:w-14">
              <IconByName name={it.icon} className="h-4 w-4 sm:h-6 sm:w-6" />
            </span>
            <div className="min-w-0">
              <h3 className="font-sans text-[0.7rem] font-bold uppercase tracking-wide sm:text-sm">{str(it.title)}</h3>
              <p className="mt-0.5 text-[0.66rem] leading-tight text-muted sm:text-xs">{str(it.text)}</p>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

function Collection({ d }: { d: Data }) {
  const { t } = useI18n();
  const site = useSite();
  const booking = site?.tenant.modules.booking !== false;
  const products: ProductCard[] = d.products ?? [];
  if (!products.length) return null;
  const cta = '!px-4 !py-2.5 text-sm';
  return (
    <Wrap className="!py-4 sm:!py-8">
      <SectionTitle title={str(d.title) || t('Notre collection', 'Our collection')} />
      {/* Mobile : 2 rangées × 2 colonnes = 4 produits visibles, la 3e colonne dépasse pour inviter à faire défiler. Écran large : grille. */}
      <div className="-mx-4 grid snap-x snap-mandatory auto-cols-[calc((100%-0.75rem)/2.25)] grid-flow-col grid-rows-2 gap-3 overflow-x-auto px-4 pb-3 scrollbar-none sm:mx-0 sm:auto-cols-auto sm:grid-flow-row sm:grid-rows-none sm:grid-cols-3 sm:gap-4 sm:overflow-visible sm:px-0 lg:grid-cols-6">
        {products.map((p, i) => (
          <div key={p.id} className="snap-start [&>article]:h-full">
            <ProductCardView product={p} index={i} instant compact />
          </div>
        ))}
      </div>
      {/* Le rendez-vous juste après les produits */}
      <div className="mt-1 flex flex-wrap justify-center gap-2 sm:mt-6 sm:gap-3">
        {booking && (
          <Link href="/rendez-vous" className={cx('btn btn-primary', cta)}>
            <CalendarHeart className="h-4 w-4" />
            {t('Prendre rendez-vous', 'Book an appointment')}
          </Link>
        )}
        <Link href="/boutique" className={cx('btn btn-outline', cta)}>
          {t('Toute la boutique', 'Whole shop')}
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </Wrap>
  );
}

function Ritual({ d }: { d: Data }) {
  const highlights: Data[] = d.highlights ?? [];
  return (
    <section className="bg-surface">
      <Wrap className={cx('grid items-center gap-4 !py-5 sm:gap-8 sm:!py-8', d.imageUrl && 'lg:grid-cols-2')}>
        {d.imageUrl && (
          <Reveal instant className="lg:order-2">
            <div className="mx-auto aspect-[16/7] max-w-xl overflow-hidden rounded-2xl bg-soft shadow-md sm:aspect-[16/8] lg:aspect-[4/3] lg:max-w-none lg:rounded-l-[8rem] lg:rounded-r-2xl">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={str(d.imageUrl)} alt="" className="h-full w-full object-cover" loading="lazy" />
            </div>
          </Reveal>
        )}
        <Reveal instant className={cx(!d.imageUrl && 'mx-auto max-w-3xl text-center')}>
          <h2 className="font-heading text-[1.25rem] font-semibold leading-tight sm:text-3xl">{str(d.title)}</h2>
          <p className="mt-1.5 text-[0.85rem] leading-snug text-muted sm:mt-3 sm:text-base">{str(d.text)}</p>
          {highlights.length > 0 && (
            <ul className="mt-3 grid grid-cols-3 divide-x divide-line sm:mt-5">
              {highlights.map((h, i) => (
                <li key={i} className="flex flex-col items-center gap-1 px-1.5 text-center sm:flex-row sm:gap-2 sm:px-4 sm:text-left">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-primary/40 text-primary sm:h-10 sm:w-10">
                    <IconByName name={h.icon} className="h-4 w-4 sm:h-5 sm:w-5" />
                  </span>
                  <span className="text-[0.7rem] font-semibold leading-tight sm:text-sm">{str(h.label)}</span>
                </li>
              ))}
            </ul>
          )}
          <div className={cx('mt-3 sm:mt-5', !d.imageUrl && 'text-center')}>
            <CtaLink cta={d.cta} variant="outline" className="!px-4 !py-2 text-sm" />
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
    <Wrap className="!py-4 sm:!py-8">
      <SectionTitle title={str(d.title)} />
      <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-3">
        {services.slice(0, 6).map((s, i) => (
          <ServiceCard key={s.id} service={s} index={i} />
        ))}
      </div>
      <div className="mt-3 text-center sm:mt-6">
        <CtaLink cta={d.cta} className="!px-4 !py-2.5 text-sm" />
      </div>
    </Wrap>
  );
}

/** Bandeau d'inscription : icône, titre et formulaire sur une même ligne */
function NewsletterBlock({ d }: { d: Data }) {
  return (
    <section className="px-4 py-3 sm:px-6 sm:py-5">
      <div className="relative mx-auto max-w-6xl overflow-hidden rounded-2xl bg-primary px-4 py-4 text-on-primary sm:rounded-3xl sm:px-8 sm:py-6">
        <div className="relative grid items-center gap-3 md:grid-cols-[1.1fr_1fr] md:gap-8">
          <div className="flex items-center gap-3">
            <Mail className="h-8 w-8 shrink-0 opacity-90 sm:h-11 sm:w-11" strokeWidth={1.4} />
            <div className="min-w-0">
              <h2 className="font-heading text-[1.05rem] font-semibold leading-tight text-on-primary sm:text-2xl">{str(d.title)}</h2>
              <p className="mt-0.5 text-[0.75rem] leading-snug opacity-90 sm:text-sm">{str(d.text)}</p>
            </div>
          </div>
          <NewsletterForm tone="primary" compact />
        </div>
      </div>
    </section>
  );
}

function Reassurance({ d }: { d: Data }) {
  const items: Data[] = d.items ?? [];
  return (
    <Wrap className="!py-3 sm:!py-6">
      <div className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-4 sm:gap-y-0 sm:divide-x sm:divide-line">
        {items.map((it, i) => (
          <Reveal key={i} instant className="flex items-center gap-2 sm:justify-center sm:px-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-soft text-primary sm:h-11 sm:w-11">
              <IconByName name={it.icon} className="h-4 w-4 sm:h-5 sm:w-5" />
            </span>
            <span className="text-[0.75rem] font-medium leading-tight sm:text-sm">{str(it.label)}</span>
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
            <Reveal key={it.id ?? i} instant className="w-[82%] shrink-0 snap-start sm:w-auto">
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

/**
 * Ordre d'affichage de l'accueil (indépendant de l'ordre d'enregistrement) :
 *  - mobile : héro, produits + rendez-vous, bandeau Hydrater/Nourrir/Sublimer, prestations, rituel, newsletter, réassurance
 *  - ordinateur : comme la maquette (héro, bandeau, produits, prestations, rituel, newsletter, réassurance)
 */
const HOME_ORDER: Record<string, string> = {
  hero: 'order-[10]',
  collection: 'order-[20] lg:order-[30]',
  benefits: 'order-[40] lg:order-[20]',
  services: 'order-[50] lg:order-[40]',
  ritual: 'order-[60] lg:order-[50]',
  newsletter: 'order-[70] lg:order-[60]',
  reassurance: 'order-[80] lg:order-[70]',
};

/** Affiche une liste de blocs de page, dans l'ordre défini dans l'administration. */
export function BlockRenderer({ blocks, home = false }: { blocks: PageBlock[]; home?: boolean }) {
  const showcase: ProductCard[] = ((blocks.find((b) => b.type === 'collection')?.data as Data | undefined)?.products as ProductCard[] | undefined) ?? [];
  const nodes = blocks.map((b) => {
    const d = b.data ?? {};
    switch (b.type) {
      case 'hero':
        return <Hero key={b.id} d={d} products={showcase} />;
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
  });
  if (!home) return <>{nodes}</>;
  return (
    <div className="flex flex-col">
      {blocks.map((b, i) => (
        <div key={b.id} className={HOME_ORDER[b.type] ?? 'order-[90]'}>
          {nodes[i]}
        </div>
      ))}
    </div>
  );
}
