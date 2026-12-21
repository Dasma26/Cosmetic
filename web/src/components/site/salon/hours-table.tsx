'use client';

import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { zoned } from '@/lib/tz';
import type { OpeningRange } from './open-now';

const DAYS_FR = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const DAYS_EN = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** Horaires de la semaine : le jour d'aujourd'hui (fuseau du salon) est mis en avant */
export function HoursTable({ hours, timezone }: { hours: OpeningRange[]; timezone: string }) {
  const { t, locale } = useI18n();
  const [today, setToday] = useState<number | null>(null);
  useEffect(() => setToday(zoned(new Date(), timezone).weekday), [timezone]);
  if (!hours.length) return <p className="text-sm text-muted">{t('Horaires communiqués sur rendez-vous.', 'Hours on appointment.')}</p>;
  const names = locale === 'en' ? DAYS_EN : DAYS_FR;
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line">
      {names.map((name, i) => {
        const wd = i + 1;
        const ranges = hours.filter((h) => h.weekday === wd).sort((a, b) => a.startTime.localeCompare(b.startTime));
        const isToday = today === wd;
        return (
          <li key={name} className={cx('flex items-center justify-between gap-3 px-4 py-2.5 text-sm', isToday && 'bg-primary/10 font-semibold text-primary')}>
            <span className="flex items-center gap-2">
              {isToday && <Clock className="h-3.5 w-3.5" aria-hidden />}
              {name}
              {isToday && <span className="rounded-full bg-primary px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wide text-on-primary">{t('Aujourd’hui', 'Today')}</span>}
            </span>
            <span className={cx('tabular-nums', !ranges.length && 'text-muted')}>{ranges.length ? ranges.map((r) => `${r.startTime} – ${r.endTime}`).join('  ·  ') : t('Fermé', 'Closed')}</span>
          </li>
        );
      })}
    </ul>
  );
}
