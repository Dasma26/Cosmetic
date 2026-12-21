'use client';

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { zoned } from '@/lib/tz';

export interface OpeningRange {
  weekday: number;
  startTime: string;
  endTime: string;
}

const DAYS_FR = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const DAYS_EN = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const minutes = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

export type OpenStatus = { open: true; until: string } | { open: false; offset: number; weekday: number; at: string } | null;

/** Ouvert maintenant ? Calculé dans le fuseau horaire du salon (et non celui du téléphone de la cliente). */
export function openStatus(hours: OpeningRange[], tz: string, now = new Date()): OpenStatus {
  if (!hours.length) return null;
  const z = zoned(now, tz);
  const cur = z.h * 60 + z.mi;
  const ranges = (wd: number) => hours.filter((h) => h.weekday === wd).sort((a, b) => minutes(a.startTime) - minutes(b.startTime));
  const today = ranges(z.weekday);
  const inside = today.find((r) => cur >= minutes(r.startTime) && cur < minutes(r.endTime));
  if (inside) return { open: true, until: inside.endTime };
  const later = today.find((r) => minutes(r.startTime) > cur);
  if (later) return { open: false, offset: 0, weekday: z.weekday, at: later.startTime };
  for (let i = 1; i <= 7; i++) {
    const wd = ((z.weekday - 1 + i) % 7) + 1;
    const first = ranges(wd)[0];
    if (first) return { open: false, offset: i, weekday: wd, at: first.startTime };
  }
  return null;
}

/** Pastille « Ouvert · jusqu'à 18:00 » / « Fermé · ouvre demain à 09:00 » */
export function OpenNowBadge({ hours, timezone, className }: { hours: OpeningRange[]; timezone: string; className?: string }) {
  const { t, locale } = useI18n();
  const [status, setStatus] = useState<OpenStatus | undefined>(undefined);
  useEffect(() => {
    const tick = () => setStatus(openStatus(hours, timezone));
    tick();
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, [hours, timezone]);
  // Rien avant l'hydratation : évite un texte « Ouvert » figé dans la page mise en cache
  if (!status) return null;
  const day = (wd: number) => (locale === 'en' ? DAYS_EN : DAYS_FR)[wd - 1];
  const text = status.open
    ? t(`Ouvert · jusqu’à ${status.until}`, `Open · until ${status.until}`)
    : status.offset === 0
      ? t(`Fermé · ouvre à ${status.at}`, `Closed · opens at ${status.at}`)
      : status.offset === 1
        ? t(`Fermé · ouvre demain à ${status.at}`, `Closed · opens tomorrow at ${status.at}`)
        : t(`Fermé · ouvre ${day(status.weekday)} à ${status.at}`, `Closed · opens ${day(status.weekday)} at ${status.at}`);
  return (
    <motion.span initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={cx('inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold sm:text-sm', status.open ? 'bg-ok/15 text-ok' : 'bg-bad/10 text-bad', className)}>
      <span className="relative flex h-2 w-2">
        {status.open && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-ok opacity-60" />}
        <span className={cx('relative inline-flex h-2 w-2 rounded-full', status.open ? 'bg-ok' : 'bg-bad')} />
      </span>
      {text}
    </motion.span>
  );
}
