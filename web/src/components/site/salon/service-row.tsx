import Link from 'next/link';
import { Clock, Sparkles } from 'lucide-react';
import { Picture } from '@/components/site/picture';
import { Reveal } from '@/components/site/parts';
import type { PublicService } from '@/lib/shop-types';
import { L, durationLabel, eur, stripHtml } from '@/lib/seo-data';

/** Ligne de prestation : photo, nom, description, durée, prix et bouton « Réserver » (rendue par le serveur : lisible par Google) */
export function ServiceRow({ service: s, index = 0 }: { service: PublicService; index?: number }) {
  const name = L(s.name);
  const text = stripHtml(L(s.description));
  return (
    <Reveal delay={Math.min(index, 6) * 0.05}>
      <article className="card card-hover flex gap-3 p-3 sm:gap-4 sm:p-4">
        <Link href={`/soins/${s.slug}`} className="relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl bg-soft sm:h-28 sm:w-28" aria-label={name}>
          {s.images[0] ? <Picture image={s.images[0]} alt={name} className="absolute inset-0" sizes="112px" /> : <span className="absolute inset-0 grid place-items-center text-primary/40"><Sparkles className="h-7 w-7" aria-hidden /></span>}
        </Link>
        <div className="flex min-w-0 flex-1 flex-col">
          <h3 className="font-heading text-[0.95rem] font-semibold leading-snug sm:text-lg">
            <Link href={`/soins/${s.slug}`} className="hover:text-primary">
              {name}
            </Link>
          </h3>
          {text && <p className="mt-0.5 line-clamp-2 text-xs text-muted sm:text-sm">{text}</p>}
          <p className="mt-1 inline-flex items-center gap-1 text-xs text-muted">
            <Clock className="h-3.5 w-3.5" aria-hidden />
            {durationLabel(s.durationMinutes)}
          </p>
          <div className="mt-auto flex items-center justify-between gap-2 pt-2">
            <span className="text-sm font-semibold text-primary sm:text-base">{s.priceCents > 0 ? `${s.priceFrom ? 'dès ' : ''}${eur(s.priceCents)}` : 'Sur devis'}</span>
            <Link href={`/rendez-vous?service=${s.slug}`} className="btn btn-outline btn-sm">
              Réserver
            </Link>
          </div>
        </div>
      </article>
    </Reveal>
  );
}
