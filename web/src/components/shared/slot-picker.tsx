'use client';

import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import { api } from '@/lib/api';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useSite } from '@/lib/theme';
import { Spinner } from '@/components/ui/feedback';

interface Props {
  serviceId: string;
  optionIds?: string[];
  value: string | null;
  onChange: (startAt: string) => void;
}

interface DayInfo {
  date: string;
  slots: number;
  available: boolean;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Calendrier du mois + créneaux libres du jour (données publiques de réservation) */
export function SlotPicker({ serviceId, optionIds, value, onChange }: Props) {
  const { t, locale } = useI18n();
  const site = useSite();
  const tz = site?.tenant.timezone ?? 'Europe/Paris';
  const now = new Date();
  const [cursor, setCursor] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const [day, setDay] = useState<string | null>(null);
  const month = `${cursor.y}-${pad(cursor.m + 1)}`;
  const opts = optionIds?.length ? optionIds.join(',') : undefined;

  const { data: days, isFetching: loadingMonth } = useQuery({
    queryKey: ['slots', 'month', serviceId, opts, month],
    queryFn: () => api.get<DayInfo[]>('/booking/availability', { serviceId, optionIds: opts, month }),
  });
  const { data: slots, isFetching: loadingDay } = useQuery({
    queryKey: ['slots', 'day', serviceId, opts, day],
    queryFn: () => api.get<{ startAt: string; endAt: string }[]>('/booking/slots', { serviceId, optionIds: opts, date: day }),
    enabled: !!day,
  });

  const byDate = useMemo(() => new Map((days ?? []).map((d) => [d.date, d])), [days]);
  const first = new Date(cursor.y, cursor.m, 1);
  const offset = (first.getDay() + 6) % 7; // semaine commençant le lundi
  const count = new Date(cursor.y, cursor.m + 1, 0).getDate();
  const cells = [...Array(offset).fill(null), ...Array.from({ length: count }, (_, i) => i + 1)];
  const monthLabel = new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', { month: 'long', year: 'numeric' }).format(first);
  const weekdays = locale === 'en' ? ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'] : ['Lu', 'Ma', 'Me', 'Je', 'Ve', 'Sa', 'Di'];
  const timeFmt = new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: tz });
  const canPrev = cursor.y > now.getFullYear() || cursor.m > now.getMonth();

  const shift = (delta: number) => {
    const d = new Date(cursor.y, cursor.m + delta, 1);
    setCursor({ y: d.getFullYear(), m: d.getMonth() });
    setDay(null);
  };

  return (
    <div className="grid gap-5 md:grid-cols-[1fr_220px]">
      <div>
        <div className="mb-3 flex items-center justify-between">
          <button type="button" onClick={() => shift(-1)} disabled={!canPrev} className="btn btn-ghost btn-icon disabled:opacity-30" aria-label={t('Mois précédent', 'Previous month')}>
            <ChevronLeft className="h-5 w-5" />
          </button>
          <p className="flex items-center gap-2 font-semibold capitalize">
            {monthLabel}
            {loadingMonth && <Spinner className="h-4 w-4" />}
          </p>
          <button type="button" onClick={() => shift(1)} className="btn btn-ghost btn-icon" aria-label={t('Mois suivant', 'Next month')}>
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted">
          {weekdays.map((w) => (
            <span key={w} className="py-1">
              {w}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {cells.map((d, i) => {
            if (d === null) return <span key={`e${i}`} />;
            const key = `${month}-${pad(d)}`;
            const info = byDate.get(key);
            const available = !!info?.available;
            const selected = day === key;
            return (
              <button key={key} type="button" disabled={!available} onClick={() => setDay(key)} className={cx('relative aspect-square rounded-2xl text-sm font-medium transition', selected ? 'bg-primary text-on-primary shadow-lg' : available ? 'bg-primary/10 text-primary hover:bg-primary/20' : 'text-muted/40')}>
                {d}
              </button>
            );
          })}
        </div>
        {!loadingMonth && days && !days.some((d) => d.available) ? (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-dashed border-line p-3 text-sm text-muted">
            <span>{t('Aucun créneau libre ce mois-ci.', 'No free slots this month.')}</span>
            <button type="button" onClick={() => shift(1)} className="font-semibold text-primary underline-offset-2 hover:underline">{t('Voir le mois suivant', 'See next month')}</button>
          </div>
        ) : (
          <p className="mt-3 text-xs text-muted">{t('Les jours en couleur ont des créneaux libres.', 'Highlighted days have free slots.')}</p>
        )}
      </div>

      <div>
        <p className="mb-2 flex items-center gap-2 text-sm font-medium">
          <Clock className="h-4 w-4 text-primary" />
          {t('Créneaux', 'Time slots')}
        </p>
        {!day ? (
          <p className="rounded-2xl border border-dashed border-line p-4 text-center text-sm text-muted">{t('Choisissez un jour', 'Pick a day')}</p>
        ) : loadingDay ? (
          <Spinner />
        ) : !slots?.length ? (
          <p className="rounded-2xl border border-dashed border-line p-4 text-center text-sm text-muted">{t('Complet ce jour-là', 'Fully booked')}</p>
        ) : (
          <AnimatePresence mode="popLayout">
            <div className="grid grid-cols-3 gap-2 md:grid-cols-2">
              {slots.map((s, i) => (
                <motion.button key={s.startAt} type="button" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: i * 0.02 }} onClick={() => onChange(s.startAt)} className={cx('rounded-xl border px-2 py-2 text-sm font-medium transition', value === s.startAt ? 'border-primary bg-primary text-on-primary' : 'border-line hover:border-primary hover:text-primary')}>
                  {timeFmt.format(new Date(s.startAt))}
                </motion.button>
              ))}
            </div>
          </AnimatePresence>
        )}
      </div>
    </div>
  );
}
