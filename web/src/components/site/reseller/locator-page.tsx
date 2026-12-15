'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { Globe, Handshake, MapPin, Navigation, Phone, Store } from 'lucide-react';
import { api } from '@/lib/api';
import { SocialIcon } from '@/components/brand/social-icons';
import { useI18n } from '@/lib/i18n';
import { directionsUrl } from '@/lib/maps';
import { CHANNELS, COUNTRIES } from '@/lib/reseller';
import { useSite } from '@/lib/theme';
import { EmptyState, ErrorState, SkeletonCards } from '@/components/ui/feedback';
import { SearchInput } from '@/components/ui/layout-bits';
import { usePageMeta } from '../use-page-meta';

interface Place {
  id: string;
  name: string;
  address: string | null;
  postalCode: string | null;
  city: string;
  country: string;
  phone: string | null;
  website: string | null;
  instagram: string | null;
  channel: string;
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

export function LocatorPage() {
  const { t } = useI18n();
  const site = useSite();
  const [search, setSearch] = useState('');
  usePageMeta(t('Où nous trouver', 'Where to find us'), t('Les points de vente Les Soins Dasma près de chez vous.', 'Les Soins Dasma stockists near you.'));
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['reseller', 'locator'], queryFn: () => api.get<Place[]>('/reseller/locator') });
  const q = norm(search.trim());
  const places = (data ?? []).filter((p) => !q || norm(`${p.name} ${p.city} ${p.postalCode ?? ''} ${p.address ?? ''}`).includes(q));
  const country = (code: string) => COUNTRIES.find((c) => c[0] === code);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
      <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="text-center">
        <h1 className="text-2xl font-semibold sm:text-3xl">{t('Où nous trouver', 'Where to find us')}</h1>
        <p className="mt-2 text-muted">{t('Les salons et boutiques qui proposent nos soins.', 'Salons and shops that stock our products.')}</p>
      </motion.div>
      <SearchInput className="mx-auto mt-6 max-w-md" value={search} onChange={setSearch} placeholder={t('Ville ou code postal…', 'City or postcode…')} />

      <div className="mt-7">
        {isLoading ? (
          <SkeletonCards count={3} />
        ) : isError ? (
          <ErrorState onRetry={() => refetch()} />
        ) : !places.length ? (
          <div className="card">
            <EmptyState icon={Store} title={q ? t('Aucun point de vente ici', 'No stockist here yet') : t('Les points de vente arrivent bientôt', 'Stockists coming soon')} text={t('Vous pouvez commander dans notre boutique en ligne.', 'You can order from our online shop.')} action={<Link href="/boutique" className="btn btn-primary">{t('Voir la boutique', 'Visit the shop')}</Link>} />
          </div>
        ) : (
          <motion.ul layout className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
            <AnimatePresence>
              {places.map((p, i) => {
                const full = [p.address, `${p.postalCode ?? ''} ${p.city}`.trim(), country(p.country) ? t(country(p.country)![1], country(p.country)![2]) : p.country].filter(Boolean).join(', ');
                return (
                  <motion.li key={p.id} layout initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.94 }} transition={{ delay: Math.min(i, 8) * 0.05 }} className="card card-hover flex flex-col p-5">
                    <div className="flex items-start gap-3">
                      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary/12 text-primary"><Store className="h-5 w-5" /></span>
                      <div className="min-w-0">
                        <h2 className="break-words text-base font-semibold leading-snug">{p.name}</h2>
                        {CHANNELS[p.channel] && p.channel !== 'OTHER' && <p className="text-xs text-muted">{t(CHANNELS[p.channel].fr, CHANNELS[p.channel].en)}</p>}
                      </div>
                    </div>
                    <p className="mt-3 flex items-start gap-2 text-sm text-muted"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" />{full}</p>
                    <div className="mt-auto flex flex-wrap gap-2 pt-4">
                      <a href={directionsUrl(`${p.name}, ${full}`)} target="_blank" rel="noopener noreferrer" className="btn btn-primary btn-sm"><Navigation className="h-4 w-4" />{t('Itinéraire', 'Directions')}</a>
                      {p.phone && <a href={`tel:${p.phone.replace(/\s/g, '')}`} className="btn btn-outline btn-icon" aria-label={t('Appeler', 'Call')}><Phone className="h-4 w-4" /></a>}
                      {p.website && /^https?:\/\//i.test(p.website) && <a href={p.website} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-icon" aria-label={t('Site web', 'Website')}><Globe className="h-4 w-4" /></a>}
                      {p.instagram && <a href={`https://instagram.com/${encodeURIComponent(p.instagram)}`} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-icon" aria-label="Instagram"><SocialIcon name="instagram" className="h-4 w-4" /></a>}
                    </div>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </motion.ul>
        )}
      </div>

      {site?.reseller?.enabled && (
        <motion.div initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} className="card-soft mt-8 flex flex-col items-center gap-3 p-6 text-center sm:flex-row sm:text-left">
          <Handshake className="h-9 w-9 shrink-0 text-primary" />
          <p className="flex-1 text-sm">{t('Vous voulez proposer nos soins dans votre établissement ?', 'Want to stock our products?')}</p>
          <Link href="/devenir-revendeur" className="btn btn-primary">{t('Devenir revendeur', 'Become a reseller')}</Link>
        </motion.div>
      )}
    </div>
  );
}
