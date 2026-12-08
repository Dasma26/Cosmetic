'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { FileQuestion, HelpCircle, ImageIcon, Mail, MapPin, Navigation, Phone } from 'lucide-react';
import { api } from '@/lib/api';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useSite } from '@/lib/theme';
import type { FaqItem, GalleryEntry, PublicService, SitePage } from '@/lib/shop-types';
import { EmptyState, ErrorState, PageLoader, Skeleton } from '@/components/ui/feedback';
import { BlockRenderer } from './blocks';
import { ContactForm, FaqAccordion, GalleryGrid } from './parts';
import { SocialLinks } from './social-links';
import { publicSocials } from '@/lib/socials';
import { usePageMeta } from './use-page-meta';
import { directionsUrl, mapsEmbedUrl, mapsUrl } from '@/lib/maps';

function Hero({ title, text }: { title: string; text?: string }) {
  return (
    <header className="bg-gradient-to-b from-surface to-canvas px-4 py-12 text-center sm:py-16">
      <motion.h1 initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} className="font-heading text-4xl font-semibold sm:text-5xl">
        {title}
      </motion.h1>
      {text && <p className="mx-auto mt-3 max-w-xl text-muted">{text}</p>}
    </header>
  );
}

export function GalleryPage() {
  const { t, L, locale } = useI18n();
  const [service, setService] = useState('');
  usePageMeta(t('Galerie', 'Gallery'));
  const services = useQuery({ queryKey: ['public-services', locale], queryFn: () => api.get<PublicService[]>('/booking/services'), retry: false });
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['gallery', service, locale], queryFn: () => api.get<GalleryEntry[]>('/site/gallery', { serviceId: service || undefined, limit: 100 }) });
  return (
    <>
      <Hero title={t('Nos réalisations', 'Our work')} text={t('Tresses, coiffures et soins : laissez-vous inspirer.', 'Braids, styles and care: get inspired.')} />
      <div className="mx-auto max-w-7xl px-4 pb-10 sm:px-6">
        {!!services.data?.length && (
          <div className="-mx-4 mb-8 flex gap-2 overflow-x-auto px-4 pb-2 scrollbar-none sm:mx-0 sm:flex-wrap sm:justify-center sm:px-0">
            {[{ id: '', name: t('Tout', 'All') }, ...services.data.map((s) => ({ id: s.id, name: L(s.name) }))].map((s) => (
              <button key={s.id || 'all'} type="button" onClick={() => setService(s.id)} className={cx('chip shrink-0 cursor-pointer !px-4 !py-1.5 !text-sm transition', service === s.id ? 'border-primary bg-primary text-on-primary' : 'border-line hover:border-primary')}>
                {s.name}
              </button>
            ))}
          </div>
        )}
        {isError ? (
          <ErrorState onRetry={() => refetch()} />
        ) : isLoading ? (
          <div className="columns-2 gap-3 lg:columns-4">
            {[260, 340, 300, 380, 280, 320, 360, 300].map((h, i) => (
              <Skeleton key={i} className="mb-3 w-full" />
            ))}
          </div>
        ) : !data?.length ? (
          <div className="card">
            <EmptyState icon={ImageIcon} title={t('Bientôt de nouvelles photos', 'New photos coming soon')} />
          </div>
        ) : (
          <GalleryGrid items={data} />
        )}
      </div>
    </>
  );
}

export function FaqPage() {
  const { t } = useI18n();
  const { locale } = useI18n();
  const [cat, setCat] = useState('');
  usePageMeta('FAQ');
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['faq', locale], queryFn: () => api.get<FaqItem[]>('/site/faq') });
  const cats = useMemo(() => [...new Set((data ?? []).map((f) => f.category).filter(Boolean))] as string[], [data]);
  const items = (data ?? []).filter((f) => !cat || f.category === cat);
  return (
    <>
      <Hero title={t('Questions fréquentes', 'Frequently asked questions')} text={t('Une question ? La réponse est peut-être déjà ici.', 'A question? The answer may already be here.')} />
      <div className="mx-auto max-w-3xl px-4 pb-10 sm:px-6">
        {cats.length > 1 && (
          <div className="mb-6 flex flex-wrap justify-center gap-2">
            {['', ...cats].map((c) => (
              <button key={c || 'all'} type="button" onClick={() => setCat(c)} className={cx('chip cursor-pointer !px-4 !py-1.5 !text-sm capitalize transition', cat === c ? 'border-primary bg-primary text-on-primary' : 'border-line hover:border-primary')}>
                {c || t('Toutes', 'All')}
              </button>
            ))}
          </div>
        )}
        {isError ? <ErrorState onRetry={() => refetch()} /> : isLoading ? <PageLoader /> : !items.length ? <div className="card"><EmptyState icon={HelpCircle} title={t('Aucune question pour le moment', 'No questions yet')} /></div> : <FaqAccordion key={cat} items={items} />}
        <p className="mt-10 text-center text-sm text-muted">
          {t('Vous ne trouvez pas votre réponse ?', "Can't find your answer?")}{' '}
          <Link href="/contact" className="font-medium text-primary hover:underline">
            {t('Écrivez-nous', 'Write to us')}
          </Link>
        </p>
      </div>
    </>
  );
}

export function ContactPage() {
  const { t, locale } = useI18n();
  const site = useSite();
  const shop = site?.shop;
  usePageMeta(t('Contact', 'Contact'));
  const address = shop?.address?.line1 ? [shop.address.line1, `${shop.address.postalCode ?? ''} ${shop.address.city ?? ''}`.trim()].filter(Boolean).join(', ') : null;
  const infos = [
    { icon: Mail, label: 'E-mail', value: shop?.email, href: shop?.email ? `mailto:${shop.email}` : undefined },
    { icon: Phone, label: t('Téléphone', 'Phone'), value: shop?.phone, href: shop?.phone ? `tel:${shop.phone.replace(/\s/g, '')}` : undefined },
    { icon: MapPin, label: t('Adresse', 'Address'), value: address, href: address ? mapsUrl(address) : undefined },
  ].filter((i) => i.value);
  return (
    <>
      <Hero title={t('Nous contacter', 'Contact us')} text={t('Une question sur un soin, une commande ou un rendez-vous ? Nous vous répondons rapidement.', 'A question about a product, an order or an appointment? We reply quickly.')} />
      <div className="mx-auto grid max-w-5xl gap-8 px-4 pb-10 sm:px-6 lg:grid-cols-[1fr_20rem]">
        <ContactForm />
        <div className="space-y-3">
          {infos.map((i, k) => (
            <motion.div key={i.label} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + k * 0.08 }} className="card flex items-start gap-3 p-4">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-soft text-primary">
                <i.icon className="h-4 w-4" />
              </span>
              <div className="min-w-0 text-sm">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">{i.label}</p>
                {i.href ? (
                  <a href={i.href} {...(/^https?:/.test(i.href) ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className={cx('hover:text-primary', i.icon === Mail && 'break-all')}>
                    {i.value}
                  </a>
                ) : (
                  <p>{i.value}</p>
                )}
              </div>
            </motion.div>
          ))}
          {address && (
            <motion.div initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + infos.length * 0.08 }} className="card overflow-hidden p-0">
              <iframe
                title={t('Plan d’accès', 'Map')}
                src={mapsEmbedUrl(address, locale)}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                className="block h-44 w-full border-0 grayscale-[30%]"
              />
              <a href={directionsUrl(address)} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-2 p-3 text-sm font-medium text-primary transition hover:bg-soft">
                <Navigation className="h-4 w-4" />
                {t('Itinéraire', 'Directions')}
              </a>
            </motion.div>
          )}
          {!!publicSocials(shop?.socials).length && (
            <motion.div initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + infos.length * 0.08 }} className="card p-4">
              <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">{t('Suivez-nous', 'Follow us')}</p>
              <SocialLinks />
            </motion.div>
          )}
        </div>
      </div>
    </>
  );
}

/** Page de contenu administrée (À propos, mentions légales, CGV…) */
export function ContentPage({ slug }: { slug: string }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const legacy = slug === 'nos-soins';
  useEffect(() => {
    if (legacy) router.replace('/boutique');
  }, [legacy, router]);
  const { data, isLoading, isError } = useQuery({ queryKey: ['site-page', slug, locale], queryFn: () => api.get<SitePage>(`/site/pages/${slug}`), retry: false, enabled: !legacy });
  usePageMeta((typeof data?.seo?.title === 'string' && data.seo.title.trim()) || data?.title, data?.seo?.description);
  if (legacy || isLoading) return <PageLoader />;
  if (isError || !data)
    return (
      <div className="mx-auto max-w-xl px-4 py-20">
        <div className="card">
          <EmptyState icon={FileQuestion} title={t('Page introuvable', 'Page not found')} text={t('Cette page n’existe pas ou n’est plus disponible.', 'This page does not exist or is no longer available.')} action={<Link href="/" className="btn btn-primary">{t("Retour à l'accueil", 'Back home')}</Link>} />
        </div>
      </div>
    );
  const hasHero = data.blocks.some((b) => b.type === 'hero');
  return (
    <>
      {!hasHero && <Hero title={data.title} />}
      <BlockRenderer blocks={data.blocks} />
    </>
  );
}
