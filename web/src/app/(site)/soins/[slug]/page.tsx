import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CalendarCheck, Clock, Info, MapPin, Navigation, Phone, Sparkles } from 'lucide-react';
import { JsonLd } from '@/components/seo/json-ld';
import { Picture } from '@/components/site/picture';
import { Reveal } from '@/components/site/parts';
import { OpenNowBadge } from '@/components/site/salon/open-now';
import { ServiceRow } from '@/components/site/salon/service-row';
import { directionsUrl } from '@/lib/maps';
import type { PublicService } from '@/lib/shop-types';
import { breadcrumbJsonLd, pageMetadata, serviceJsonLd } from '@/lib/seo';
import { L, clip, durationLabel, eur, fetchApi, getConfig, getGallery, getServices, inCity, intlPhone, salonInfo, stripHtml } from '@/lib/seo-data';

export const revalidate = 300;

type Params = { params: Promise<{ slug: string }> };

/** Une prestation introuvable (404) n'est pas une API endormie (statut 0) : seule la première donne une vraie page « introuvable » */
async function load(slug: string) {
  const r = await fetchApi<PublicService>(`/booking/services/${encodeURIComponent(slug)}`);
  if (r.status === 404) notFound();
  if (!r.data) throw new Error('Service momentanément indisponible');
  return r.data;
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const r = await fetchApi<PublicService>(`/booking/services/${encodeURIComponent(slug)}`);
  if (!r.data) return { title: 'Prestation', robots: { index: false, follow: true } };
  const [config] = await Promise.all([getConfig()]);
  const s = salonInfo(config);
  const name = L(r.data.name);
  const own = stripHtml(L(r.data.description));
  const price = r.data.priceCents > 0 ? `, ${r.data.priceFrom ? 'dès ' : ''}${eur(r.data.priceCents)}` : '';
  const description = own ? clip(`${name}${inCity(s)} : ${own}`) : `${name} chez ${s.name}${inCity(s)} : ${durationLabel(r.data.durationMinutes)}${price}. Réservez en ligne.`;
  const image = r.data.images[0]?.jpegUrl ?? r.data.images[0]?.url;
  return pageMetadata({ title: `${name}${inCity(s)}`, description, path: `/soins/${r.data.slug}`, image });
}

export default async function ServicePage({ params }: Params) {
  const { slug } = await params;
  const service = await load(slug);
  const [config, all, photos] = await Promise.all([getConfig(), getServices(), getGallery(6, service.id)]);
  const s = salonInfo(config);
  const phone = intlPhone(s.phone);
  const name = L(service.name);
  const description = L(service.description);
  const instructions = L(service.instructions);
  const others = all.filter((x) => x.id !== service.id).slice(0, 4);
  const groups = new Map<string, PublicService['options']>();
  for (const o of service.options ?? []) groups.set(o.group ?? '', [...(groups.get(o.group ?? '') ?? []), o]);

  return (
    <>
      <JsonLd data={[serviceJsonLd(service, s), breadcrumbJsonLd([{ name: 'Accueil', path: '/' }, { name: 'Le salon', path: '/salon' }, { name, path: `/soins/${service.slug}` }])]} />

      <div className="mx-auto max-w-6xl px-3 pb-10 pt-4 sm:px-6 sm:pt-8">
        <nav aria-label="Fil d’Ariane" className="mb-4 flex items-center gap-1.5 overflow-x-auto whitespace-nowrap text-xs text-muted [scrollbar-width:none]">
          <Link href="/" className="hover:text-primary">Accueil</Link>
          <span aria-hidden>/</span>
          <Link href="/salon" className="hover:text-primary">Le salon</Link>
          <span aria-hidden>/</span>
          <span className="text-ink">{name}</span>
        </nav>

        <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr] lg:gap-10">
          {/* Photo */}
          <Reveal instant>
            <div className="relative aspect-[4/3] overflow-hidden rounded-[1.75rem] bg-soft shadow-lg sm:aspect-[16/11]">
              {service.images[0] ? <Picture image={service.images[0]} alt={name} priority fit="contain" className="absolute inset-0" sizes="(min-width:1024px) 55vw, 100vw" /> : <span className="absolute inset-0 grid place-items-center text-primary/40"><Sparkles className="h-14 w-14" aria-hidden /></span>}
            </div>
            {service.images.length > 1 && (
              <div className="mt-2 grid grid-cols-4 gap-2">
                {service.images.slice(1, 5).map((img, i) => (
                  <div key={img.id} className="relative aspect-square overflow-hidden rounded-xl bg-soft">
                    <Picture image={img} alt={`${name} — photo ${i + 2}`} className="absolute inset-0" sizes="120px" />
                  </div>
                ))}
              </div>
            )}
          </Reveal>

          {/* Informations et réservation */}
          <div className="flex flex-col gap-4">
            <Reveal instant>
              <p className="text-[0.65rem] font-semibold uppercase tracking-[0.25em] text-primary sm:text-xs">{s.name}{s.city ? ` · ${s.city}` : ''}</p>
              <h1 className="mt-1 font-heading text-3xl font-semibold leading-tight sm:text-4xl">{name}</h1>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-primary/10 px-3 py-1 text-lg font-semibold text-primary">{service.priceCents > 0 ? `${service.priceFrom ? 'dès ' : ''}${eur(service.priceCents)}` : 'Sur devis'}</span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1 text-sm text-muted">
                  <Clock className="h-4 w-4" aria-hidden /> {durationLabel(service.durationMinutes)}
                </span>
              </div>
            </Reveal>

            {description && <p className="whitespace-pre-line text-[0.95rem] leading-relaxed text-ink/90">{description}</p>}

            <div className="flex flex-wrap gap-2">
              <Link href={`/rendez-vous?service=${service.slug}`} className="btn btn-primary">
                <CalendarCheck className="h-4 w-4" aria-hidden /> Réserver ce soin
              </Link>
              {phone && (
                <a href={`tel:${phone}`} className="btn btn-outline">
                  <Phone className="h-4 w-4" aria-hidden /> Appeler
                </a>
              )}
            </div>

            {instructions && (
              <Reveal>
                <div className="flex gap-3 rounded-2xl bg-soft p-4 text-sm">
                  <Info className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
                  <p>
                    <strong>À savoir avant de venir : </strong>
                    {instructions}
                  </p>
                </div>
              </Reveal>
            )}

            {groups.size > 0 && (
              <Reveal>
                <div className="card space-y-4 p-4">
                  <h2 className="font-heading text-lg font-semibold">Options possibles</h2>
                  {Array.from(groups.entries()).map(([group, opts]) => (
                    <div key={group}>
                      {group && <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">{group}</p>}
                      <ul className="divide-y divide-line text-sm">
                        {opts.map((o) => (
                          <li key={o.id} className="flex items-center justify-between gap-3 py-2">
                            <span>{L(o.name)}</span>
                            <span className="shrink-0 text-muted">
                              {o.priceCents > 0 ? `+ ${eur(o.priceCents)}` : 'inclus'}
                              {o.extraMinutes > 0 ? ` · +${durationLabel(o.extraMinutes)}` : ''}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </Reveal>
            )}

            {s.fullAddress && (
              <Reveal>
                <div className="card-soft space-y-2 p-4 text-sm">
                  <OpenNowBadge hours={s.hours} timezone={s.timezone} />
                  <p className="flex items-start gap-2">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                    <address className="not-italic">{s.fullAddress}</address>
                  </p>
                  <a href={directionsUrl(s.fullAddress)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-medium text-primary underline-offset-4 hover:underline">
                    <Navigation className="h-4 w-4" aria-hidden /> Obtenir un itinéraire
                  </a>
                </div>
              </Reveal>
            )}
          </div>
        </div>

        {photos.length > 0 && (
          <section className="mt-10">
            <h2 className="font-heading text-2xl font-semibold">Réalisations</h2>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
              {photos.map((g, i) => (
                <Reveal key={g.id} delay={i * 0.04}>
                  <div className="aspect-square overflow-hidden rounded-2xl bg-soft">
                    <Picture image={g.media} alt={L(g.media.alt) || L(g.caption) || `${name} — réalisation ${i + 1}`} className="transition duration-700 hover:scale-105" sizes="(min-width:640px) 33vw, 50vw" />
                  </div>
                </Reveal>
              ))}
            </div>
          </section>
        )}

        {others.length > 0 && (
          <section className="mt-10">
            <h2 className="font-heading text-2xl font-semibold">Nos autres prestations</h2>
            <div className="mt-3 grid gap-3 lg:grid-cols-2">
              {others.map((v, i) => (
                <ServiceRow key={v.id} service={v} index={i} />
              ))}
            </div>
            <p className="mt-4 text-center">
              <Link href="/salon" className="text-sm font-medium text-primary underline-offset-4 hover:underline">
                Voir le salon et toutes les prestations
              </Link>
            </p>
          </section>
        )}
      </div>
    </>
  );
}
