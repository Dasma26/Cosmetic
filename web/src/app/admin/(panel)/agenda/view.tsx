'use client';

import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, ChevronLeft, ChevronRight, ClipboardList, Plus } from 'lucide-react';
import { ApiError, api, errorMessage } from '@/lib/api';
import { cx } from '@/lib/format';
import { useIsDesktop } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import { useSite } from '@/lib/theme';
import { addDays, dayLabel, mondayOf, sameDay, todayIn, weekdayOf, ymdKey, zoned, zonedToDate, type Ymd } from '@/lib/tz';
import type { Appointment } from '@/lib/types';
import { AppointmentDrawer, toLocalInput } from '@/components/admin/appointment-drawer';
import { Closures, WeeklyHours } from '@/components/admin/availability-panels';
import { NewAppointmentModal } from '@/components/admin/new-appointment-modal';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/feedback';
import { PageHeader, Tabs } from '@/components/ui/layout-bits';
import { useConfirm } from '@/components/ui/overlay';
import { Switch } from '@/components/ui/form';
import { useToast } from '@/components/ui/toast';

const START_H = 7;
const END_H = 21;
const HOUR_PX = 60;
const SNAP = 15;
type Tab = 'calendar' | 'hours' | 'closures';

const TONE: Record<string, string> = {
  PENDING: 'border-warn bg-warn/15 text-ink',
  CONFIRMED: 'border-primary bg-primary/15 text-ink',
  COMPLETED: 'border-ok bg-ok/15 text-ink',
  NO_SHOW: 'border-line bg-soft text-muted line-through',
  CANCELLED: 'border-line bg-soft/60 text-muted line-through opacity-70',
};

export function AgendaView() {
  const { t, L, locale, time } = useI18n();
  const site = useSite();
  const tz = site?.tenant.timezone ?? 'Europe/Paris';
  const router = useRouter();
  const sp = useSearchParams();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const desktop = useIsDesktop();
  const [tab, setTab] = useState<Tab>('calendar');
  const [day, setDay] = useState<Ymd>(() => todayIn('Europe/Paris'));
  // ?open= (liens internes) ou ?rdv= (anciens e-mails et notifications)
  const linkedId = sp.get('open') ?? sp.get('rdv');
  const [openId, setOpenId] = useState<string | null>(linkedId);
  const [creating, setCreating] = useState<string | null>(null);
  const [showCancelled, setShowCancelled] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  // Rendez-vous ouvert depuis un lien : le calendrier se place sur son jour
  const linked = useQuery({ queryKey: ['admin', 'appointment', linkedId], queryFn: () => api.get<Appointment>(`/admin/agenda/appointments/${linkedId}`), enabled: !!linkedId });

  // Positionne la vue sur le rendez-vous ouvert par lien, sinon sur « aujourd'hui » (fuseau de la boutique)
  useEffect(() => {
    if (linked.data) {
      const z = zoned(linked.data.startAt, tz);
      setDay({ y: z.y, m: z.m, d: z.d });
    } else setDay(todayIn(tz));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tz, linked.data?.id]);

  const monday = mondayOf(day);
  const week = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const days = desktop ? week : [day];
  const from = zonedToDate(week[0].y, week[0].m, week[0].d, 0, 0, tz).toISOString();
  const last = week[6];
  const to = zonedToDate(last.y, last.m, last.d, 23, 59, tz).toISOString();

  const { data: list } = useQuery({
    queryKey: ['admin', 'agenda', 'list', from, to, showCancelled],
    queryFn: () => api.get<Appointment[]>('/admin/agenda', { from, to, ...(showCancelled ? { status: ['PENDING', 'CONFIRMED', 'COMPLETED', 'NO_SHOW', 'CANCELLED'] } : {}) }),
    placeholderData: (p) => p,
    refetchInterval: 60_000,
    enabled: tab === 'calendar',
  });

  // Ce qui n'est pas réservable est grisé : jours/heures hors horaires d'ouverture, congés, plages bloquées, mode vacances
  const { data: exceptions } = useQuery({ queryKey: ['admin', 'agenda', 'exceptions'], queryFn: () => api.get<{ id: string; type: 'CLOSED' | 'OPEN' | 'BLOCKED'; startAt: string; endAt: string; reason?: string | null }[]>('/admin/agenda/exceptions'), enabled: tab === 'calendar' });
  const { data: rules } = useQuery({ queryKey: ['admin', 'agenda', 'rules'], queryFn: () => api.get<{ weekday: number; startTime: string; endTime: string }[]>('/admin/agenda/rules'), enabled: tab === 'calendar' });
  const vacation = site?.vacation?.enabled ? site.vacation : null;
  const hm = (v: string) => { const [h, m] = v.split(':').map(Number); return h * 60 + (m || 0); };
  type Block = { from: number; to: number; label: string; kind: 'rules' | 'exception' | 'vacation' };
  /** Plages non réservables d'une journée, en minutes depuis minuit (heure de la boutique) */
  const closedOn = (d: Ymd): Block[] => {
    const dayStart = zonedToDate(d.y, d.m, d.d, 0, 0, tz).getTime();
    const n = addDays(d, 1);
    const dayEnd = zonedToDate(n.y, n.m, n.d, 0, 0, tz).getTime();
    const out: Block[] = [];
    const clip = (e: { startAt: string; endAt: string }) => {
      const a = Math.max(new Date(e.startAt).getTime(), dayStart);
      const b = Math.min(new Date(e.endAt).getTime(), dayEnd);
      return b > a ? ([Math.round((a - dayStart) / 60_000), Math.round((b - dayStart) / 60_000)] as const) : null;
    };
    if (vacation) {
      const until = vacation.until ? vacation.until.slice(0, 10) : null;
      if (!until || ymdKey(d) <= until) out.push({ from: 0, to: 1440, label: t('Vacances', 'Holiday'), kind: 'vacation' });
    }
    // Horaires d'ouverture de la semaine (+ ouvertures exceptionnelles) : tout le reste est « fermé »
    if (rules) {
      const open: [number, number][] = rules.filter((r) => r.weekday === weekdayOf(d)).map((r) => [hm(r.startTime), hm(r.endTime)]);
      for (const e of exceptions ?? []) if (e.type === 'OPEN') { const c = clip(e); if (c) open.push([c[0], c[1]]); }
      open.sort((a, b) => a[0] - b[0]);
      let cursor = 0;
      for (const [a, b] of open) { if (a > cursor) out.push({ from: cursor, to: a, label: t('Fermé', 'Closed'), kind: 'rules' }); cursor = Math.max(cursor, b); }
      if (cursor < 1440) out.push({ from: cursor, to: 1440, label: t('Fermé', 'Closed'), kind: 'rules' });
    }
    for (const e of exceptions ?? []) {
      if (e.type === 'OPEN') continue;
      const c = clip(e);
      if (c) out.push({ from: c[0], to: c[1], label: e.reason?.trim() || (e.type === 'BLOCKED' ? t('Bloqué', 'Blocked') : t('Congé', 'Time off')), kind: 'exception' });
    }
    return out;
  };
  /** Journée entièrement fermée (aucun horaire, congé, vacances) */
  const isDayClosed = (d: Ymd) => closedOn(d).some((c) => c.from <= START_H * 60 && c.to >= END_H * 60 - 5) || (!!rules && closedOn(d).reduce((acc, c) => acc + (Math.min(c.to, END_H * 60) - Math.max(c.from, START_H * 60) > 0 ? Math.min(c.to, END_H * 60) - Math.max(c.from, START_H * 60) : 0), 0) >= (END_H - START_H) * 60 - 5);

  /** Libellé relatif : « Aujourd'hui », « Demain », « Après-demain », « Hier »… */
  const dayDiff = (a: Ymd, b: Ymd) => Math.round((Date.UTC(a.y, a.m - 1, a.d) - Date.UTC(b.y, b.m - 1, b.d)) / 86_400_000);
  const relative = (d: Ymd) => {
    const n = dayDiff(d, todayIn(tz));
    if (n === 0) return t("Aujourd'hui", 'Today');
    if (n === 1) return t('Demain', 'Tomorrow');
    if (n === 2) return t('Après-demain', 'In 2 days');
    if (n === -1) return t('Hier', 'Yesterday');
    if (n === -2) return t('Avant-hier', '2 days ago');
    return n > 0 ? t(`Dans ${n} jours`, `In ${n} days`) : t(`Il y a ${-n} jours`, `${-n} days ago`);
  };
  const relativeWeek = () => {
    const n = Math.round(dayDiff(mondayOf(day), mondayOf(todayIn(tz))) / 7);
    if (n === 0) return t('Cette semaine', 'This week');
    if (n === 1) return t('Semaine prochaine', 'Next week');
    if (n === -1) return t('Semaine dernière', 'Last week');
    return n > 0 ? t(`Dans ${n} semaines`, `In ${n} weeks`) : t(`Il y a ${-n} semaines`, `${-n} weeks ago`);
  };
  // Balayage gauche / droite sur téléphone : jour suivant / précédent
  const touch = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (tab === 'calendar' && scroller.current) scroller.current.scrollTop = Math.max(0, (8 - START_H) * HOUR_PX - 10);
  }, [tab, desktop]);

  const byDay = useMemo(() => {
    const m = new Map<string, Appointment[]>();
    for (const a of list ?? []) {
      const z = zoned(a.startAt, tz);
      const k = ymdKey(z);
      m.set(k, [...(m.get(k) ?? []), a]);
    }
    return m;
  }, [list, tz]);

  const move = async (a: Appointment, target: Ymd, minutes: number) => {
    const iso = zonedToDate(target.y, target.m, target.d, Math.floor(minutes / 60), minutes % 60, tz).toISOString();
    if (iso === new Date(a.startAt).toISOString()) return;
    const run = async (force: boolean): Promise<void> => {
      try {
        await api.patch(`/admin/agenda/appointments/${a.id}/move`, { startAt: iso, force, notifyCustomer: true });
        toast.success(t('Rendez-vous déplacé, la cliente est prévenue', 'Appointment moved, the customer was notified'));
        qc.invalidateQueries({ queryKey: ['admin', 'agenda'] });
      } catch (e) {
        if (!force && e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 401 && e.status !== 403) {
          if (await confirm({ title: t('Créneau indisponible', 'Slot unavailable'), message: `${e.message} ${t('Déplacer quand même ?', 'Move anyway?')}`, confirmLabel: t('Forcer', 'Force'), danger: true })) return run(true);
        } else toast.error(errorMessage(e));
      }
    };
    await run(false);
  };

  const minutesAt = (e: { clientY: number }, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    const raw = ((e.clientY - r.top) / HOUR_PX) * 60 + START_H * 60;
    return Math.min(END_H * 60 - SNAP, Math.max(START_H * 60, Math.round(raw / SNAP) * SNAP));
  };

  const onDrop = (e: DragEvent<HTMLDivElement>, d: Ymd) => {
    e.preventDefault();
    const a = (list ?? []).find((x) => x.id === (dragId ?? e.dataTransfer.getData('text/plain')));
    setDragId(null);
    if (a) move(a, d, minutesAt(e, e.currentTarget));
  };

  const title = desktop
    ? `${dayLabel(days[0], locale, { day: 'numeric', month: 'long' })} – ${dayLabel(days[6], locale, { day: 'numeric', month: 'long', year: 'numeric' })}`
    : dayLabel(day, locale, { weekday: 'long', day: 'numeric', month: 'long' });
  const step = desktop ? 7 : 1;
  const today = todayIn(tz);
  const nowMin = (() => { const z = zoned(new Date(), tz); return z.h * 60 + z.mi; })();
  const hours = Array.from({ length: END_H - START_H }, (_, i) => START_H + i);

  return (
    <>
      <PageHeader
        title={t('Agenda', 'Agenda')}
        description={t('Glissez un rendez-vous pour le déplacer ; la cliente est prévenue automatiquement.', 'Drag an appointment to move it; the customer is notified automatically.')}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/rendez-vous"><Button variant="outline" icon={ClipboardList}>{t('Historique', 'History')}</Button></Link>
            <Button icon={Plus} onClick={() => setCreating(toLocalInput(new Date(), tz).slice(0, 11) + '10:00')}>{t('Nouveau rendez-vous', 'New appointment')}</Button>
          </div>
        }
      />
      <Tabs value={tab} onChange={setTab} tabs={[{ key: 'calendar', label: t('Calendrier', 'Calendar') }, { key: 'hours', label: t('Horaires', 'Hours') }, { key: 'closures', label: t('Congés', 'Time off') }]} />

      <div className="mt-5">
        {tab === 'hours' && <WeeklyHours />}
        {tab === 'closures' && <Closures />}
        {tab === 'calendar' && (
          <div className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-3">
              <div className="flex items-center gap-2">
                <Button size="icon" variant="outline" icon={ChevronLeft} aria-label={t('Précédent', 'Previous')} onClick={() => setDay(addDays(day, -step))} />
                <Button size="sm" variant={(desktop ? week.some((w) => sameDay(w, today)) : sameDay(day, today)) ? 'primary' : 'outline'} onClick={() => setDay(today)}>{t("Aujourd'hui", 'Today')}</Button>
                <Button size="icon" variant="outline" icon={ChevronRight} aria-label={t('Suivant', 'Next')} onClick={() => setDay(addDays(day, step))} />
                <label className="btn btn-outline btn-icon relative cursor-pointer" aria-label={t('Aller à une date', 'Go to a date')}>
                  <CalendarDays className="h-5 w-5" />
                  <input type="date" value={ymdKey(day)} onChange={(e) => { const [y, m, d] = e.target.value.split('-').map(Number); if (y && m && d) setDay({ y, m, d }); }} className="absolute inset-0 cursor-pointer opacity-0" />
                </label>
              </div>
              <div className="flex min-w-0 flex-col">
                <h2 className="text-base font-semibold capitalize sm:text-lg">{title}</h2>
                <span className="text-xs font-medium text-primary">{desktop ? relativeWeek() : relative(day)}</span>
              </div>
              <Switch checked={showCancelled} onChange={setShowCancelled} label={t('Annulés', 'Cancelled')} />
            </div>

            {!desktop && (
              <div className="grid grid-cols-7 gap-1 border-b border-line px-2 py-2">
                {week.map((d) => {
                  const shut = isDayClosed(d);
                  const count = (byDay.get(ymdKey(d)) ?? []).filter((a) => a.status !== 'CANCELLED').length;
                  const selected = sameDay(d, day);
                  return (
                    <button key={ymdKey(d)} type="button" onClick={() => setDay(d)} className={cx('flex flex-col items-center rounded-2xl py-1.5 text-center transition', selected ? 'bg-primary text-on-primary shadow-sm' : shut ? 'bg-soft/70 text-muted/60' : 'hover:bg-soft')}>
                      <span className="text-[10px] uppercase">{dayLabel(d, locale, { weekday: 'short' }).slice(0, 3)}</span>
                      <span className={cx('text-base font-semibold', shut && !selected && 'line-through decoration-muted/40')}>{d.d}</span>
                      <span className={cx('mt-0.5 h-1.5 w-1.5 rounded-full', count ? (selected ? 'bg-on-primary' : 'bg-primary') : 'bg-transparent')} />
                    </button>
                  );
                })}
              </div>
            )}

            <div
              ref={scroller}
              className="max-h-[70vh] overflow-auto"
              onTouchStart={(e) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
              onTouchEnd={(e) => {
                const start = touch.current;
                touch.current = null;
                if (desktop || !start) return;
                const dx = e.changedTouches[0].clientX - start.x;
                const dy = e.changedTouches[0].clientY - start.y;
                if (Math.abs(dx) > 70 && Math.abs(dy) < 50) setDay(addDays(day, dx < 0 ? 1 : -1));
              }}
            >
              <div className={cx('grid', desktop && 'min-w-[640px] sm:min-w-0')} style={{ gridTemplateColumns: `${desktop ? 52 : 40}px repeat(${days.length}, minmax(0, 1fr))` }}>
                {/* En-têtes de jours */}
                <div className="sticky top-0 z-20 border-b border-line bg-surface" />
                {days.map((d) => (
                  <button key={ymdKey(d)} type="button" onClick={() => { setDay(d); }} className={cx('sticky top-0 z-20 border-b border-l border-line bg-surface py-2 text-center text-sm', sameDay(d, today) && 'text-primary')}>
                    <span className="block text-xs uppercase text-muted">{dayLabel(d, locale, { weekday: 'short' })}</span>
                    <span className={cx('mx-auto mt-0.5 grid h-8 w-8 place-items-center rounded-full text-base font-semibold', sameDay(d, today) && 'bg-primary text-on-primary')}>{d.d}</span>
                    {isDayClosed(d) && <span className="mt-1 block text-[10px] font-semibold uppercase tracking-wide text-bad">{t('Fermé', 'Closed')}</span>}
                  </button>
                ))}

                {/* Axe des heures */}
                <div className="relative" style={{ height: hours.length * HOUR_PX }}>
                  {hours.map((h, i) => <span key={h} className="absolute right-2 -translate-y-1/2 text-[11px] text-muted" style={{ top: i * HOUR_PX }}>{i === 0 ? '' : `${h}:00`}</span>)}
                </div>

                {/* Colonnes */}
                {days.map((d) => {
                  const items = (byDay.get(ymdKey(d)) ?? []).filter((a) => showCancelled || a.status !== 'CANCELLED');
                  const closed = closedOn(d);
                  return (
                    <div
                      key={ymdKey(d)}
                      className="relative border-l border-line"
                      style={{ height: hours.length * HOUR_PX, backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${HOUR_PX - 1}px, var(--c-line) ${HOUR_PX - 1}px, var(--c-line) ${HOUR_PX}px)` }}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => onDrop(e, d)}
                      onClick={async (e) => {
                        if (e.target !== e.currentTarget) return;
                        const mins = minutesAt(e, e.currentTarget);
                        const hit = closed.find((c) => mins >= c.from && mins < c.to);
                        if (hit && !(await confirm({ title: t('Période fermée', 'Closed period'), message: t(`Ce créneau est dans une période bloquée (${hit.label}). Les clientes ne peuvent pas le réserver. Créer quand même un rendez-vous ?`, `This slot is in a blocked period (${hit.label}). Customers cannot book it. Create an appointment anyway?`), confirmLabel: t('Créer quand même', 'Create anyway') }))) return;
                        setCreating(`${ymdKey(d)}T${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`);
                      }}
                    >
                      {closed.map((c, i) => {
                        const top = ((Math.max(c.from, START_H * 60) - START_H * 60) / 60) * HOUR_PX;
                        const height = ((Math.min(c.to, END_H * 60) - Math.max(c.from, START_H * 60)) / 60) * HOUR_PX;
                        if (height <= 0) return null;
                        return (
                          <div key={i} className={cx('pointer-events-none absolute inset-x-0 z-[1] overflow-hidden', c.kind === 'rules' ? 'bg-ink/[0.06]' : 'border-y border-bad/20 bg-bad/5')} style={{ top, height, backgroundImage: 'repeating-linear-gradient(135deg, transparent 0 7px, rgb(0 0 0 / 0.05) 7px 8px)' }}>
                            {(c.kind !== 'rules' || height >= 90) && <span className={cx('m-1 inline-block rounded-md bg-surface/90 px-1.5 py-0.5 text-[10px] font-semibold shadow-sm', c.kind === 'rules' ? 'text-muted' : 'text-bad')}>{c.label}</span>}
                          </div>
                        );
                      })}
                      {sameDay(d, today) && nowMin >= START_H * 60 && nowMin <= END_H * 60 && (
                        <div className="pointer-events-none absolute inset-x-0 z-10 flex items-center" style={{ top: ((nowMin - START_H * 60) / 60) * HOUR_PX }}>
                          <span className="-ml-1 h-2 w-2 rounded-full bg-bad" /><span className="h-px flex-1 bg-bad" />
                        </div>
                      )}
                      {items.map((a) => {
                        const z = zoned(a.startAt, tz);
                        const startMin = z.h * 60 + z.mi;
                        const top = Math.max(0, ((startMin - START_H * 60) / 60) * HOUR_PX);
                        const height = Math.max(28, (a.durationMinutes / 60) * HOUR_PX - 2);
                        const draggable = ['PENDING', 'CONFIRMED'].includes(a.status);
                        return (
                          <div
                            key={a.id}
                            role="button"
                            tabIndex={0}
                            draggable={draggable}
                            onDragStart={(e) => { setDragId(a.id); e.dataTransfer.setData('text/plain', a.id); e.dataTransfer.effectAllowed = 'move'; }}
                            onDragEnd={() => setDragId(null)}
                            onClick={(e) => { e.stopPropagation(); setOpenId(a.id); }}
                            onKeyDown={(e) => e.key === 'Enter' && setOpenId(a.id)}
                            className={cx('absolute inset-x-1 z-[2] overflow-hidden rounded-xl border-l-4 px-2 py-1 text-left text-xs shadow-sm transition hover:shadow-md', TONE[a.status] ?? TONE.CONFIRMED, draggable && 'cursor-grab active:cursor-grabbing', dragId === a.id && 'opacity-40')}
                            style={{ top, height }}
                            title={`${a.customerName} · ${L(a.service.name)}`}
                          >
                            <p className="truncate font-semibold">{time(a.startAt)} · {a.customerName}</p>
                            {height > 44 && <p className="truncate opacity-80">{L(a.service.name)}</p>}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 border-t border-line px-4 py-3 text-xs text-muted">
              <Badge tone="warning">{t('À valider', 'Pending')}</Badge><Badge tone="primary">{t('Confirmé', 'Confirmed')}</Badge><Badge tone="success">{t('Réalisé', 'Done')}</Badge><span className="inline-flex items-center gap-1.5"><span className="h-3 w-5 rounded border border-bad/30 bg-bad/10" style={{ backgroundImage: 'repeating-linear-gradient(135deg, transparent 0 3px, rgb(0 0 0 / 0.12) 3px 4px)' }} />{t('Fermé, congé ou vacances', 'Closed, time off or holiday')}</span>
              <span className="ml-auto hidden sm:inline">{t('Cliquez sur un créneau vide pour créer un rendez-vous.', 'Click an empty slot to create an appointment.')}</span>
            </div>
          </div>
        )}
      </div>

      <AppointmentDrawer id={openId} onClose={() => { setOpenId(null); if (linkedId) router.replace('/admin/agenda'); }} />
      <NewAppointmentModal open={!!creating} onClose={() => setCreating(null)} initialStart={creating ?? undefined} />
    </>
  );
}
