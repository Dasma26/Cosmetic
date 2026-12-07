'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, ChevronLeft, ChevronRight, Clock, Flower2, Gem, Gift, Headset, Heart, Leaf, Droplet, Send, ShieldCheck, Sparkles, Star, Sun, Truck, X, type LucideIcon } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import type { FaqItem, GalleryEntry, PublicService } from '@/lib/shop-types';
import { Field, Input, Textarea } from '@/components/ui/form';
import { PaymentModeBadge } from './payment-mode';
import { Picture } from './picture';

export const ICON_MAP: Record<string, LucideIcon> = {
  drop: Droplet,
  leaf: Leaf,
  sparkles: Sparkles,
  diamond: Gem,
  heart: Heart,
  shield: ShieldCheck,
  truck: Truck,
  headset: Headset,
  star: Star,
  gift: Gift,
  flower: Flower2,
  sun: Sun,
};
export const IconByName = ({ name, className }: { name?: string; className?: string }) => {
  const Icon = (name && ICON_MAP[name]) || Sparkles;
  return <Icon className={className} />;
};

/** Apparition douce au défilement */
/** `instant` : dans un carrousel horizontal, une carte à moitié hors écran ne doit pas attendre d'être « vue » */
export function Reveal({ children, delay = 0, className, instant = false }: { children: ReactNode; delay?: number; className?: string; instant?: boolean }) {
  return (
    <motion.div initial={instant ? false : { opacity: 0, y: 28 }} whileInView={instant ? undefined : { opacity: 1, y: 0 }} viewport={{ once: true, margin: '-60px' }} transition={{ duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] }} className={className}>
      {children}
    </motion.div>
  );
}

export function SectionTitle({ eyebrow, title, text, align = 'center', className }: { eyebrow?: string; title: ReactNode; text?: ReactNode; align?: 'center' | 'left'; className?: string }) {
  return (
    <Reveal className={cx('mb-3 max-w-2xl sm:mb-6', align === 'center' && 'mx-auto text-center', className)}>
      {eyebrow && <p className="mb-1 text-[0.65rem] font-semibold uppercase tracking-[0.25em] text-primary sm:mb-2 sm:text-xs">{eyebrow}</p>}
      <h2 className="font-heading text-[1.35rem] font-semibold leading-tight sm:text-3xl">{title}</h2>
      {text && <p className="mt-1.5 text-sm text-muted sm:mt-3 sm:text-base">{text}</p>}
    </Reveal>
  );
}

/** Contenu HTML saisi dans l'administration : on retire tout ce qui est exécutable. */
export function sanitizeHtml(html: string): string {
  return html
    .replace(/<\s*(script|style|iframe|object|embed|link|meta|form)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*(script|style|iframe|object|embed|link|meta|form)[^>]*\/?>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*("|')\s*javascript:[^"']*\2/gi, '$1="#"');
}

export function SafeHtml({ html, className }: { html: string; className?: string }) {
  return <div className={cx('rich', className)} dangerouslySetInnerHTML={{ __html: sanitizeHtml(html) }} />;
}

// ─── FAQ ────────────────────────────────────────────────────────────────────

export function FaqAccordion({ items }: { items: FaqItem[] }) {
  const [open, setOpen] = useState<string | null>(items[0]?.id ?? null);
  return (
    <div className="space-y-3">
      {items.map((f, i) => {
        const isOpen = open === f.id;
        return (
          <Reveal key={f.id} delay={Math.min(i, 5) * 0.04}>
            <div className={cx('card overflow-hidden transition-colors', isOpen && 'border-primary/40 bg-surface')}>
              <button type="button" onClick={() => setOpen(isOpen ? null : f.id)} aria-expanded={isOpen} className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left">
                <span className="font-medium">{f.question}</span>
                <ChevronDown className={cx('h-5 w-5 shrink-0 text-primary transition-transform duration-300', isOpen && 'rotate-180')} />
              </button>
              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25 }} className="overflow-hidden">
                    <div className="px-5 pb-5 text-[0.95rem] leading-relaxed text-muted">{f.answer}</div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </Reveal>
        );
      })}
    </div>
  );
}

// ─── Contact ────────────────────────────────────────────────────────────────

export function ContactForm({ className }: { className?: string }) {
  const { t } = useI18n();
  const [v, setV] = useState({ name: '', email: '', phone: '', subject: '', message: '', website: '' });
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((s) => ({ ...s, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setState('sending');
    try {
      await api.post('/site/contact', { ...v, phone: v.phone || undefined, subject: v.subject || undefined });
      setState('sent');
    } catch (err) {
      setError(errorMessage(err));
      setState('idle');
    }
  };

  if (state === 'sent')
    return (
      <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className={cx('card-soft p-8 text-center', className)}>
        <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-full bg-primary text-on-primary">
          <Send className="h-6 w-6" />
        </div>
        <h3 className="font-heading text-xl font-semibold">{t('Message envoyé !', 'Message sent!')}</h3>
        <p className="mt-2 text-sm text-muted">{t('Merci, nous vous répondons très vite par e-mail.', 'Thank you, we will reply to you by email very soon.')}</p>
      </motion.div>
    );

  return (
    <form onSubmit={submit} className={cx('card space-y-4 p-5 sm:p-7', className)}>
      <input type="text" tabIndex={-1} autoComplete="off" value={v.website} onChange={set('website')} className="hidden" aria-hidden />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('Nom', 'Name')} required>
          <Input required value={v.name} onChange={set('name')} maxLength={120} autoComplete="name" />
        </Field>
        <Field label={t('Adresse e-mail', 'Email')} required>
          <Input required type="email" value={v.email} onChange={set('email')} autoComplete="email" />
        </Field>
        <Field label={t('Téléphone (facultatif)', 'Phone (optional)')}>
          <Input type="tel" value={v.phone} onChange={set('phone')} autoComplete="tel" />
        </Field>
        <Field label={t('Objet', 'Subject')}>
          <Input value={v.subject} onChange={set('subject')} maxLength={160} />
        </Field>
      </div>
      <Field label="Message" required>
        <Textarea required rows={6} value={v.message} onChange={set('message')} maxLength={4000} />
      </Field>
      {error && <p className="rounded-2xl border border-bad/30 bg-bad/10 px-4 py-3 text-sm text-bad">{error}</p>}
      <button type="submit" disabled={state === 'sending'} className="btn btn-primary w-full sm:w-auto">
        <Send className="h-4 w-4" />
        {state === 'sending' ? t('Envoi…', 'Sending…') : t('Envoyer le message', 'Send message')}
      </button>
    </form>
  );
}

// ─── Galerie + lightbox ─────────────────────────────────────────────────────

export function GalleryGrid({ items }: { items: GalleryEntry[] }) {
  const { t } = useI18n();
  const [index, setIndex] = useState<number | null>(null);
  useEffect(() => {
    if (index === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIndex(null);
      if (e.key === 'ArrowRight') setIndex((i) => (i === null ? i : (i + 1) % items.length));
      if (e.key === 'ArrowLeft') setIndex((i) => (i === null ? i : (i - 1 + items.length) % items.length));
    };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [index, items.length]);
  const current = index !== null ? items[index] : null;

  return (
    <>
      <div className="columns-2 gap-3 sm:gap-4 lg:columns-3 xl:columns-4">
        {items.map((g, i) => (
          <motion.button
            key={g.id}
            type="button"
            onClick={() => setIndex(i)}
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-30px' }}
            transition={{ delay: Math.min(i % 4, 3) * 0.06 }}
            whileHover={{ y: -4 }}
            className="group relative mb-3 block w-full break-inside-avoid overflow-hidden text-left sm:mb-4"
          >
            <Picture image={g.media} framed alt={g.caption ?? ''} className="transition duration-500 group-hover:brightness-90 [&_img]:h-auto [&_img]:object-cover" sizes="(min-width:1024px) 25vw, 50vw" />
            {g.caption && <span className="pointer-events-none absolute inset-x-0 bottom-0 rounded-b-[inherit] bg-gradient-to-t from-black/60 to-transparent p-3 text-xs text-white opacity-0 transition group-hover:opacity-100">{g.caption}</span>}
          </motion.button>
        ))}
      </div>
      <AnimatePresence>
        {current && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[90] flex flex-col items-center justify-center bg-black/90 p-4" onClick={() => setIndex(null)} role="dialog" aria-modal>
            <button type="button" className="absolute right-4 top-4 rounded-full bg-white/10 p-2.5 text-white hover:bg-white/20" onClick={() => setIndex(null)} aria-label={t('Fermer', 'Close')}>
              <X className="h-5 w-5" />
            </button>
            {items.length > 1 && (
              <>
                <button type="button" className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-3 text-white hover:bg-white/20" onClick={(e) => { e.stopPropagation(); setIndex((index! - 1 + items.length) % items.length); }} aria-label={t('Précédente', 'Previous')}>
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <button type="button" className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-3 text-white hover:bg-white/20" onClick={(e) => { e.stopPropagation(); setIndex((index! + 1) % items.length); }} aria-label={t('Suivante', 'Next')}>
                  <ChevronRight className="h-5 w-5" />
                </button>
              </>
            )}
            <motion.div key={current.id} initial={{ scale: 0.92, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="max-h-[82vh] max-w-full" onClick={(e) => e.stopPropagation()}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={current.media.jpegUrl ?? current.media.url ?? ''} alt={current.caption ?? ''} className="max-h-[78vh] max-w-full rounded-2xl object-contain" />
            </motion.div>
            {(current.caption || current.service) && (
              <p className="mt-3 text-center text-sm text-white/90">
                {current.caption}
                {current.service && (
                  <Link href={`/rendez-vous?service=${current.service.slug}`} className="ml-2 underline" onClick={(e) => e.stopPropagation()}>
                    {t('Réserver ce style', 'Book this style')}
                  </Link>
                )}
              </p>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

// ─── Prestations ────────────────────────────────────────────────────────────

export function ServiceCard({ service: s, index = 0 }: { service: PublicService; index?: number }) {
  const { t, L, money } = useI18n();
  const h = Math.floor(s.durationMinutes / 60);
  const duration = h > 0 ? `${h} h${s.durationMinutes % 60 ? String(s.durationMinutes % 60).padStart(2, '0') : ''}` : `${s.durationMinutes} min`;
  return (
    <motion.article initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-20px' }} transition={{ delay: Math.min(index, 5) * 0.06 }} whileTap={{ scale: 0.985 }} className="card card-hover group flex flex-col overflow-hidden">
      <Link href={`/rendez-vous?service=${s.slug}`} className="flex flex-1 flex-col">
        <div className="relative aspect-[16/9] overflow-hidden bg-soft sm:aspect-[16/10]">
          {s.images[0] ? <Picture image={s.images[0]} alt={L(s.name)} fit="contain" className="absolute inset-0 transition duration-700 group-hover:scale-[1.03]" sizes="(min-width:1024px) 33vw, 50vw" /> : <div className="absolute inset-0 grid place-items-center text-primary/40"><Sparkles className="h-10 w-10" /></div>}
        </div>
        <div className="flex flex-1 flex-col gap-1 p-2.5 sm:gap-2 sm:p-4">
          <h3 className="line-clamp-2 font-heading text-[0.85rem] font-semibold leading-snug sm:text-lg">{L(s.name)}</h3>
          {s.description && <p className="hidden line-clamp-2 text-sm text-muted sm:block">{L(s.description)}</p>}
          <PaymentModeBadge mode={s.paymentMode} amount={money(s.depositCents)} className="self-start !px-1.5 !py-0 text-[0.62rem] sm:text-xs" />
          <div className="mt-auto flex items-center justify-between gap-1 pt-1 text-[0.72rem] sm:pt-3 sm:text-sm">
            <span className="inline-flex items-center gap-1 text-muted">
              <Clock className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              {duration}
            </span>
            <span className="font-semibold text-primary">
              {s.priceFrom ? `${t('dès', 'from')} ` : ''}{money(s.priceCents)}
            </span>
          </div>
        </div>
      </Link>
    </motion.article>
  );
}
