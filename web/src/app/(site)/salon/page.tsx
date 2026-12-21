import type { Metadata } from 'next';
import Link from 'next/link';
import { CalendarCheck, ExternalLink, Mail, MapPin, Navigation, Phone, Star } from 'lucide-react';
import { JsonLd } from '@/components/seo/json-ld';
import { Picture } from '@/components/site/picture';
import { Reveal } from '@/components/site/parts';
import { HoursTable } from '@/components/site/salon/hours-table';
import { OpenNowBadge } from '@/components/site/salon/open-now';
import { ServiceRow } from '@/components/site/salon/service-row';
import { SocialLinks } from '@/components/site/social-links';
import { directionsUrl, mapsEmbedUrl } from '@/lib/maps';
import { breadcrumbJsonLd, describe, faqJsonLd, pageMetadata } from '@/lib/seo';
import { absUrl, getConfig, getFaq, getGallery, getServices, intlPhone, L, salonInfo, stripHtml } from '@/lib/seo-data';

export const revalidate = 300;

export async function generateMetadata(): Promise<Metadata> {
  const [{ title, description }, gallery] = await Promise.all([describe('salon'), getGallery(1)]);
  return pageMetadata({ title, description, path: '/salon', image: gallery[0]?.media.jpegUrl ?? gallery[0]?.media.url });
}

const TABS = [
  { id: 'services', label: 'Prestations' },
  { id: 'photos', label: 'Photos' },
  { id: 'a-propos', label: 'À propos' },
  { id: 'acces', label: 'Accès' },
  { id: 'questions', label: 'Questions' },
];

export default async function SalonPage() {
  const [config, services, gallery, faq] = await Promise.all([getConfig(), getServices(), getGallery(9), getFaq()]);
  const s = salonInfo(config);
  const phone = intlPhone(s.phone);
  const hero = gallery[0]?.media ?? null;
  const share = absUrl(typeof config?.seo?.shareImageUrl === 'string' ? config.seo.shareImageUrl : undefined);
  const faqLd = faqJsonLd(faq);
  const tabs = TABS.filter((t) => (t.id === 'services' ? services.length : t.id === 'photos' ? gallery.length : t.id === 'acces' ? s.fullAddress : t.id === 'questions' ? faq.length : true));

  return (
    <>
      <JsonLd data={[breadcrumbJsonLd([{ name: 'Accueil', path: '/' }, { name: 'Le salon', path: '/salon' }]), ...(faqLd ? [faqLd] : [])]} />

      {/* ───────── En-tête : photo, nom, ouverture, adresse, actions ───────── */}
      <section className="mx-auto max-w-6xl px-3 pt-3 sm:px-6 sm:pt-6">
        <div className="relative isolate overflow-hidden rounded-[1.75rem] bg-primary text-white shadow-xl">
          {hero?.url || share ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={hero?.jpegUrl ?? hero?.url ?? share} alt="" aria-hidden fetchPriority="high" className="absolute inset-0 -z-10 h-full w-full object-cover" />
          ) : null}
          <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black/80 via-black/40 to-black/10" />
          <div className="flex min-h-[18rem] flex-col justify-end gap-3 p-5 sm:min-h-[24rem] sm:p-10">
            <Reveal instant>
              <p className="text-[0.65rem] font-semibold uppercase tracking-[0.25em] text-white/80 sm:text-xs">Salon afro · Head spa{s.city ? ` · ${s.city}` : ''}</p>
              <h1 className="mt-1 font-heading text-3xl font-semibold leading-tight sm:text-5xl">{s.name}</h1>
            </Reveal>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
              <OpenNowBadge hours={s.hours} timezone={s.timezone} className="!bg-white/90 !text-ink" />
              {s.fullAddress && (
                <a href={directionsUrl(s.fullAddress)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 underline-offset-4 hover:underline">
                  <MapPin className="h-4 w-4" aria-hidden />
                  {s.fullAddress}
                </a>
              )}
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <Link href="/rendez-vous" className="btn btn-primary !bg-white !text-ink hover:!bg-white/90">
                <CalendarCheck className="h-4 w-4" aria-hidden /> Prendre rendez-vous
              </Link>
              {phone && (
                <a href={`tel:${phone}`} className="btn !border-white/60 !bg-white/10 !text-white backdrop-blur hover:!bg-white/20">
                  <Phone className="h-4 w-4" aria-hidden /> Appeler
                </a>
              )}
              {s.fullAddress && (
                <a href={directionsUrl(s.fullAddress)} target="_blank" rel="noopener noreferrer" className="btn !border-white/60 !bg-white/10 !text-white backdrop-blur hover:!bg-white/20">
                  <Navigation className="h-4 w-4" aria-hidden /> Itinéraire
                </a>
              )}
            </div>
          </div>
        </div>

        {/* Onglets : une seule ligne, défilement horizontal sur petit écran */}
        <nav aria-label="Sections de la page" className="mt-4 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {tabs.map((t) => (
            <a key={t.id} href={`#${t.id}`} className="shrink-0 rounded-full border border-line px-4 py-1.5 text-sm font-medium transition hover:border-primary hover:text-primary">
              {t.label}
            </a>
          ))}
        </nav>
      </section>

      <div className="mx-auto max-w-6xl space-y-10 px-3 pb-10 pt-6 sm:space-y-14 sm:px-6 sm:pt-8">
        {/* ───────── Prestations ───────── */}
        {services.length > 0 && (
          <section id="services" className="scroll-mt-24">
            <Reveal>
              <h2 className="font-heading text-2xl font-semibold sm:text-3xl">Nos prestations{s.city ? ` à ${s.city}` : ''}</h2>
              <p className="mt-1 text-sm text-muted">Choisissez un soin, puis un créneau libre : la réservation se fait en quelques clics.</p>
            </Reveal>
            <div className="mt-4 grid gap-3 lg:grid-cols-2">
              {services.map((v, i) => (
                <ServiceRow key={v.id} service={v} index={i} />
              ))}
            </div>
          </section>
        )}

        {/* ───────── Photos ───────── */}
        {gallery.length > 0 && (
          <section id="photos" className="scroll-mt-24">
            <Reveal>
              <h2 className="font-heading text-2xl font-semibold sm:text-3xl">Photos du salon</h2>
            </Reveal>
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
              {gallery.slice(0, 6).map((g, i) => (
                <Reveal key={g.id} delay={i * 0.04} className={i === 0 ? 'col-span-2 sm:col-span-1 sm:row-span-2' : ''}>
                  <div className={`overflow-hidden rounded-2xl bg-soft ${i === 0 ? 'aspect-[16/10] sm:aspect-auto sm:h-full' : 'aspect-square'}`}>
                    <Picture image={g.media} alt={L(g.media.alt) || L(g.caption) || `${s.name} — photo ${i + 1}`} className="transition duration-700 hover:scale-105" sizes="(min-width:640px) 33vw, 50vw" />
                  </div>
                </Reveal>
              ))}
            </div>
            <p className="mt-3 text-center">
              <Link href="/galerie" className="text-sm font-medium text-primary underline-offset-4 hover:underline">
                Voir toute la galerie
              </Link>
            </p>
          </section>
        )}

        {/* ───────── À propos : contact et horaires ───────── */}
        <section id="a-propos" className="scroll-mt-24">
          <Reveal>
            <h2 className="font-heading text-2xl font-semibold sm:text-3xl">À propos</h2>
          </Reveal>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <Reveal>
              <div className="card space-y-4 p-4 sm:p-6">
                <h3 className="font-heading text-lg font-semibold">Contact</h3>
                <ul className="space-y-3 text-sm">
                  {phone && (
                    <li>
                      <a href={`tel:${phone}`} className="inline-flex items-center gap-3 hover:text-primary">
                        <span className="grid h-9 w-9 place-items-center rounded-full bg-soft text-primary"><Phone className="h-4 w-4" aria-hidden /></span>
                        {s.phone}
                      </a>
                    </li>
                  )}
                  {s.email && (
                    <li>
                      <a href={`mailto:${s.email}`} className="inline-flex items-center gap-3 break-all hover:text-primary">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-soft text-primary"><Mail className="h-4 w-4" aria-hidden /></span>
                        {s.email}
                      </a>
                    </li>
                  )}
                  {s.fullAddress && (
                    <li className="flex items-start gap-3">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-soft text-primary"><MapPin className="h-4 w-4" aria-hidden /></span>
                      <address className="not-italic">{s.fullAddress}</address>
                    </li>
                  )}
                </ul>
                <SocialLinks />
              </div>
            </Reveal>
            <Reveal delay={0.08}>
              <div className="card space-y-3 p-4 sm:p-6">
                <h3 className="font-heading text-lg font-semibold">Horaires d’ouverture</h3>
                <HoursTable hours={s.hours} timezone={s.timezone} />
              </div>
            </Reveal>
          </div>
        </section>

        {/* ───────── Accès : plan et itinéraire ───────── */}
        {s.fullAddress && (
          <section id="acces" className="scroll-mt-24">
            <Reveal>
              <h2 className="font-heading text-2xl font-semibold sm:text-3xl">Nous trouver</h2>
            </Reveal>
            <Reveal delay={0.05}>
              <div className="card mt-4 overflow-hidden p-0">
                <iframe title={`Plan d’accès ${s.name}`} src={mapsEmbedUrl(s.fullAddress, 'fr')} loading="lazy" referrerPolicy="no-referrer-when-downgrade" className="block h-64 w-full border-0 sm:h-80" />
                <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <address className="text-sm not-italic">{s.fullAddress}</address>
                  <a href={directionsUrl(s.fullAddress)} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm">
                    <Navigation className="h-4 w-4" aria-hidden /> Obtenir un itinéraire
                  </a>
                </div>
              </div>
            </Reveal>
          </section>
        )}

        {/* ───────── Avis Google ───────── */}
        {(s.googleReviewUrl || s.googleProfileUrl) && (
          <Reveal>
            <section className="card-soft flex flex-col items-center gap-3 p-6 text-center sm:p-8">
              <span className="grid h-12 w-12 place-items-center rounded-full bg-primary/10 text-primary"><Star className="h-6 w-6" aria-hidden /></span>
              <h2 className="font-heading text-xl font-semibold sm:text-2xl">Vous êtes venue au salon ?</h2>
              <p className="max-w-md text-sm text-muted">Votre avis aide d’autres clientes à nous trouver. Merci d’avance pour votre retour.</p>
              <div className="flex flex-wrap justify-center gap-2">
                {s.googleReviewUrl && (
                  <a href={s.googleReviewUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary">
                    <Star className="h-4 w-4" aria-hidden /> Laisser un avis Google
                  </a>
                )}
                {s.googleProfileUrl && (
                  <a href={s.googleProfileUrl} target="_blank" rel="noopener noreferrer me" className="btn btn-outline">
                    <ExternalLink className="h-4 w-4" aria-hidden /> Voir notre fiche Google
                  </a>
                )}
              </div>
            </section>
          </Reveal>
        )}

        {/* ───────── Questions fréquentes (administrées dans Contenu › FAQ) ───────── */}
        {faq.length > 0 && (
          <section id="questions" className="scroll-mt-24">
            <Reveal>
              <h2 className="font-heading text-2xl font-semibold sm:text-3xl">Préparer votre venue</h2>
              <p className="mt-1 text-sm text-muted">Les réponses aux questions les plus posées.</p>
            </Reveal>
            <div className="mt-4 space-y-2">
              {faq.map((q, i) => (
                <Reveal key={q.id} delay={Math.min(i, 5) * 0.04}>
                  <details className="card group p-4 open:shadow-md">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-medium [&::-webkit-details-marker]:hidden">
                      {stripHtml(q.question)}
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-soft text-primary transition group-open:rotate-45" aria-hidden>+</span>
                    </summary>
                    <p className="mt-3 text-sm leading-relaxed text-muted">{stripHtml(q.answer)}</p>
                  </details>
                </Reveal>
              ))}
            </div>
          </section>
        )}
      </div>
    </>
  );
}
