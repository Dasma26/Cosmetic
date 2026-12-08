'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, CalendarCheck, CalendarDays, Camera, Check, CircleDollarSign, Clock, CreditCard, FlaskConical, Gift, Loader2, LogIn, Sparkles, Timer, Wallet, X } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useSite } from '@/lib/theme';
import type { BookingQuote, BookingResult, PublicService } from '@/lib/shop-types';
import { SlotPicker } from '@/components/shared/slot-picker';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState, PageLoader } from '@/components/ui/feedback';
import { Checkbox, Field, Input, Textarea } from '@/components/ui/form';
import { useToast } from '@/components/ui/toast';
import { PaymentModeBadge } from './payment-mode';
import { Picture } from './picture';
import { ServiceCard } from './parts';
import { StripePay } from './stripe-pay';
import { usePageMeta } from './use-page-meta';

type Step = 'service' | 'options' | 'slot' | 'details';
const ORDER: Step[] = ['service', 'options', 'slot', 'details'];

type PayChoice = 'ON_SITE' | 'DEPOSIT' | 'FULL';

/** « 42 », « 42,5 », « 42.50 € » → centimes (null si illisible) */
const parseEuros = (raw: string): number | null => {
  const n = Number.parseFloat(raw.replace(/\s/g, '').replace(',', '.').replace(/[^\d.]/g, ''));
  return Number.isFinite(n) ? Math.round(n * 100) : null;
};
/** Centimes → texte du champ (« 42 » ou « 42,50 ») */
const eurosText = (cents: number) => (cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2).replace('.', ','));

const duration = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? String(m % 60).padStart(2, '0') : ''}` : `${m} min`);

function Countdown({ until, onExpire }: { until: string; onExpire?: () => void }) {
  const [left, setLeft] = useState(() => Math.max(0, Math.floor((new Date(until).getTime() - Date.now()) / 1000)));
  useEffect(() => {
    const id = setInterval(() => {
      const s = Math.max(0, Math.floor((new Date(until).getTime() - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) {
        clearInterval(id);
        onExpire?.();
      }
    }, 1000);
    return () => clearInterval(id);
  }, [until, onExpire]);
  return (
    <span className="tabular-nums">
      {String(Math.floor(left / 60)).padStart(2, '0')}:{String(left % 60).padStart(2, '0')}
    </span>
  );
}

export function BookingView() {
  const { t, L, money, locale, dateTime } = useI18n();
  const toast = useToast();
  const site = useSite();
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const { status, user } = useAuth();

  const slug = sp.get('service');
  const optionIds = useMemo(() => (sp.get('options') ?? '').split(',').filter(Boolean), [sp]);
  const start = sp.get('start');
  const [step, setStep] = useState<Step>('service');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [terms, setTerms] = useState(false);
  const [choice, setChoice] = useState<PayChoice>('ON_SITE');
  const [depositText, setDepositText] = useState('');
  const [result, setResult] = useState<BookingResult | null>(null);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  usePageMeta(t('Prendre rendez-vous', 'Book an appointment'));

  const services = useQuery({ queryKey: ['public-services', locale], queryFn: () => api.get<PublicService[]>('/booking/services') });
  const service = services.data?.find((s) => s.slug === slug);

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  // Restaure l'étape à partir de l'URL (retour de connexion, lien partagé…)
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current || !services.data) return;
    restored.current = true;
    if (service) setStep(start ? 'details' : 'options');
  }, [services.data, service, start]);
  useEffect(() => {
    if (user?.phone && !phone) setPhone(user.phone);
  }, [user?.phone]); // eslint-disable-line react-hooks/exhaustive-deps

  const quote = useQuery({
    queryKey: ['booking-quote', service?.id, optionIds],
    queryFn: () => api.get<BookingQuote>('/booking/quote', { serviceId: service!.id, optionIds }),
    enabled: !!service,
    placeholderData: (p) => p,
  });
  const q = quote.data;
  const price = q?.priceCents ?? 0;
  const payOnSite = q ? q.payOnSite ?? q.paymentMode === 'FREE' : true;
  const minDeposit = Math.min(price, q?.minDepositCents ?? 500);
  // Prestation ou options changées : on repart de l'acompte proposé par la boutique (et du paiement sur place si permis)
  useEffect(() => {
    if (!q) return;
    setChoice((c) => (c === 'ON_SITE' && !payOnSite ? 'DEPOSIT' : c));
    setDepositText(eurosText(q.depositCents));
  }, [q?.priceCents, q?.depositCents, payOnSite]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setChoice('ON_SITE'); }, [service?.id]);
  const effectiveChoice: PayChoice = price <= 0 ? 'ON_SITE' : choice === 'ON_SITE' && !payOnSite ? 'DEPOSIT' : choice;
  const typedDeposit = parseEuros(depositText);
  const depositCents = typedDeposit === null ? 0 : Math.min(price, typedDeposit);
  const depositError =
    effectiveChoice !== 'DEPOSIT' ? null
    : typedDeposit === null || typedDeposit <= 0 ? t('Indiquez le montant de votre acompte.', 'Enter your deposit amount.')
    : typedDeposit < minDeposit ? t(`L’acompte minimum est de ${money(minDeposit)}.`, `The minimum deposit is ${money(minDeposit)}.`)
    : null;
  // Montant à régler en ligne maintenant : rien (sur place), l'acompte choisi, ou la totalité
  const dueNow = !q ? 0 : effectiveChoice === 'FULL' ? price : effectiveChoice === 'DEPOSIT' ? depositCents : 0;
  const balance = q ? Math.max(0, price - dueNow) : 0;
  const mode = dueNow <= 0 ? 'FREE' : dueNow >= price ? 'FULL' : 'DEPOSIT';
  const quickAmounts = useMemo(() => {
    if (!q || price <= 0) return [];
    const list = [
      { key: 'min', label: t('Minimum', 'Minimum'), cents: minDeposit },
      { key: 'suggested', label: t('Proposé', 'Suggested'), cents: q.depositCents },
      { key: 'half', label: '50 %', cents: Math.round(price / 200) * 100 },
    ].filter((x) => x.cents >= minDeposit && x.cents < price);
    return list.filter((x, i) => list.findIndex((y) => y.cents === x.cents) === i);
  }, [q, price, minDeposit, t]);

  const groups = useMemo(() => {
    const m = new Map<string, PublicService['options']>();
    for (const o of service?.options ?? []) m.set(o.group ?? '', [...(m.get(o.group ?? '') ?? []), o]);
    return [...m.entries()];
  }, [service]);

  const create = useMutation({
    mutationFn: () => api.post<BookingResult>('/booking/appointments', { serviceId: service!.id, optionIds, startAt: start, customerNotes: notes.trim() || undefined, inspirationUrls: photos, phone: phone.trim() || undefined, locale, acceptTerms: terms, paymentChoice: effectiveChoice, depositAmountCents: effectiveChoice === 'DEPOSIT' ? depositCents : undefined }),
    onSuccess: (r) => {
      if (!r.payment.required) setDone(true);
      setResult(r);
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const simulate = useMutation({
    mutationFn: () => api.post(`/booking/appointments/${result!.appointment.id}/simulate-deposit`),
    onSuccess: () => setDone(true),
    onError: (e) => toast.error(e),
  });

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    const room = 4 - photos.length;
    if (room <= 0) return;
    const form = new FormData();
    Array.from(files).slice(0, room).forEach((f) => form.append('files', f));
    setUploading(true);
    try {
      const r = await api.upload<{ id: string; url: string }[]>('/booking/inspiration', form);
      setPhotos((p) => [...p, ...r.map((x) => x.url)].slice(0, 4));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  if (services.isLoading || status === 'loading') return <PageLoader />;
  if (services.isError) return <div className="mx-auto max-w-xl px-4 py-16"><ErrorState onRetry={() => services.refetch()} /></div>;
  if (site?.tenant.modules.booking === false || !services.data?.length)
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <div className="card"><EmptyState icon={CalendarDays} title={t('Les rendez-vous ne sont pas ouverts pour le moment', 'Appointments are not open right now')} action={<Link href="/contact" className="btn btn-primary">{t('Nous contacter', 'Contact us')}</Link>} /></div>
      </div>
    );

  const here = ORDER.indexOf(step);
  const go = (s: Step) => setStep(s);
  const next = `${pathname}?${sp.toString()}`;
  const labels: Record<Step, string> = { service: t('Prestation', 'Service'), options: t('Options', 'Options'), slot: t('Créneau', 'Slot'), details: t('Validation', 'Confirm') };

  // ─── Écran de confirmation ────────────────────────────────────────────────
  if (done && result) {
    const a = result.appointment;
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 sm:py-16">
        <motion.div initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} className="card overflow-hidden text-center">
          <div className="bg-gradient-to-b from-primary/15 to-transparent px-6 pb-6 pt-10">
            <motion.div initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 220, damping: 12 }} className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-ok/15 text-ok">
              <CalendarCheck className="h-10 w-10" />
            </motion.div>
            <h1 className="mt-5 font-heading text-3xl font-semibold">{a.status === 'CONFIRMED' ? t('Rendez-vous confirmé !', 'Appointment confirmed!') : t('Demande enregistrée !', 'Request received!')}</h1>
            <p className="mt-2 text-muted">{a.status === 'CONFIRMED' ? t('Un e-mail de confirmation vous a été envoyé.', 'A confirmation email has been sent.') : t('Nous validons votre demande très vite. Vous recevrez un e-mail.', 'We will confirm your request shortly. You will receive an email.')}</p>
          </div>
          <dl className="grid gap-3 px-6 py-6 text-left text-sm sm:grid-cols-2">
            <div><dt className="label">{t('Prestation', 'Service')}</dt><dd className="font-medium">{L(a.service.name)}</dd></div>
            <div><dt className="label">{t('Date', 'Date')}</dt><dd className="font-medium">{dateTime(a.startAt)}</dd></div>
            <div><dt className="label">{t('Référence', 'Reference')}</dt><dd className="font-medium">{a.number}</dd></div>
            <div>
              <dt className="label">{a.paymentMode === 'FREE' ? t('Paiement', 'Payment') : a.paymentMode === 'FULL' ? t('Payé en totalité', 'Paid in full') : t('Acompte réglé', 'Deposit paid')}</dt>
              <dd className="font-medium">{a.paymentMode === 'FREE' ? t(`Sur place · ${money(a.priceCents)}`, `On site · ${money(a.priceCents)}`) : money(a.depositPaidCents || a.depositCents)}</dd>
            </div>
            {a.paymentMode === 'DEPOSIT' && <div><dt className="label">{t('Reste à régler sur place', 'Balance due on site')}</dt><dd className="font-medium">{money(Math.max(0, a.priceCents - (a.depositPaidCents || a.depositCents)))}</dd></div>}
          </dl>
          {a.service.instructions && <p className="mx-6 mb-6 rounded-2xl bg-soft p-4 text-left text-sm"><strong>{t('À savoir avant de venir : ', 'Before you come: ')}</strong>{L(a.service.instructions)}</p>}
          <div className="flex flex-wrap justify-center gap-3 border-t border-line p-6">
            {a.googleCalendarUrl && <a href={a.googleCalendarUrl} target="_blank" rel="noopener noreferrer" className="btn btn-outline">Google Calendar</a>}
            {a.icsUrl && <a href={a.icsUrl} className="btn btn-outline">Apple / Outlook</a>}
            <Link href={`/compte/rendez-vous/${a.id}`} className="btn btn-primary">{t('Voir mon rendez-vous', 'View my appointment')}</Link>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      <header className="mb-8 text-center">
        <h1 className="font-heading text-4xl font-semibold sm:text-5xl">{t('Prendre rendez-vous', 'Book an appointment')}</h1>
        <p className="mx-auto mt-3 max-w-xl text-muted">{t('Choisissez votre prestation, un créneau libre, et réservez en quelques clics.', 'Pick your service and a free slot, and book in a few clicks.')}</p>
      </header>

      {/* Progression */}
      <ol className="mx-auto mb-8 flex max-w-2xl items-center gap-2">
        {ORDER.map((s, i) => (
          <li key={s} className="flex flex-1 items-center gap-2">
            <button type="button" disabled={i >= here || !!result} onClick={() => go(s)} className="flex items-center gap-2 disabled:cursor-default">
              <span className={cx('grid h-8 w-8 shrink-0 place-items-center rounded-full border text-sm font-semibold transition-colors', i < here ? 'border-primary bg-primary text-on-primary' : i === here ? 'border-primary bg-primary/10 text-primary' : 'border-line text-muted')}>{i < here ? <Check className="h-4 w-4" /> : i + 1}</span>
              <span className={cx('hidden text-sm font-medium sm:block', i === here ? 'text-ink' : 'text-muted')}>{labels[s]}</span>
            </button>
            {i < ORDER.length - 1 && <span className={cx('h-0.5 flex-1 rounded-full', i < here ? 'bg-primary' : 'bg-line')} />}
          </li>
        ))}
      </ol>

      <div className={cx('grid gap-8', step !== 'service' && 'lg:grid-cols-[1fr_22rem]')}>
        <div className="min-w-0">
          <AnimatePresence mode="wait" initial={false}>
            {step === 'service' && (
              <motion.div key="s" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {services.data.map((s, i) => (
                  <div key={s.id} onClickCapture={(e) => { e.preventDefault(); e.stopPropagation(); update({ service: s.slug, options: null, start: null }); setStep(s.options.length ? 'options' : 'slot'); }} className="cursor-pointer">
                    <ServiceCard service={s} index={i} />
                  </div>
                ))}
              </motion.div>
            )}

            {step === 'options' && service && (
              <motion.div key="o" initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 16 }} className="space-y-5">
                <div className="card space-y-5 p-5 sm:p-6">
                  <h2 className="font-heading text-xl font-semibold">{t('Personnalisez votre prestation', 'Customise your service')}</h2>
                  {groups.length === 0 && <p className="text-sm text-muted">{t('Aucune option pour cette prestation.', 'No options for this service.')}</p>}
                  {groups.map(([g, opts]) => (
                    <div key={g}>
                      {g && <p className="label">{g}</p>}
                      <div className="space-y-2.5">
                        {opts.map((o) => {
                          const on = optionIds.includes(o.id);
                          return (
                            <button key={o.id} type="button" onClick={() => update({ options: (on ? optionIds.filter((x) => x !== o.id) : [...optionIds, o.id]).join(','), start: null })} aria-pressed={on} className={cx('flex w-full items-center gap-3 rounded-2xl border p-4 text-left transition', on ? 'border-primary bg-primary/5 ring-2 ring-primary/25' : 'border-line hover:border-primary')}>
                              <span className={cx('grid h-6 w-6 shrink-0 place-items-center rounded-lg border-2 transition', on ? 'border-primary bg-primary text-on-primary' : 'border-line')}>{on && <Check className="h-3.5 w-3.5" />}</span>
                              <span className="flex-1 font-medium">{L(o.name)}</span>
                              <span className="text-right text-sm text-muted">
                                {o.priceCents > 0 && <span className="block font-medium text-ink">+ {money(o.priceCents)}</span>}
                                {o.extraMinutes > 0 && <span>+ {duration(o.extraMinutes)}</span>}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex gap-3">
                  <Button variant="outline" icon={ArrowLeft} onClick={() => { update({ service: null, options: null, start: null }); go('service'); }}>{t('Changer', 'Change')}</Button>
                  <Button className="flex-1 sm:flex-none" onClick={() => go('slot')}>{t('Choisir un créneau', 'Pick a slot')}</Button>
                </div>
              </motion.div>
            )}

            {step === 'slot' && service && (
              <motion.div key="t" initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 16 }} className="space-y-5">
                <div className="card p-4 sm:p-6">
                  <h2 className="mb-4 font-heading text-xl font-semibold">{t('Choisissez votre créneau', 'Choose your slot')}</h2>
                  <SlotPicker serviceId={service.id} optionIds={optionIds} value={start} onChange={(v) => update({ start: v })} />
                </div>
                <div className="flex gap-3">
                  <Button variant="outline" icon={ArrowLeft} onClick={() => go(service.options.length ? 'options' : 'service')}>{t('Retour', 'Back')}</Button>
                  <Button className="flex-1 sm:flex-none" disabled={!start} onClick={() => go('details')}>{t('Continuer', 'Continue')}</Button>
                </div>
              </motion.div>
            )}

            {step === 'details' && service && start && (
              <motion.div key="d" initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 16 }} className="space-y-5">
                {status !== 'authenticated' ? (
                  <div className="card space-y-4 p-6 text-center">
                    <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-soft text-primary"><LogIn className="h-6 w-6" /></span>
                    <h2 className="font-heading text-xl font-semibold">{t('Un compte pour gérer votre rendez-vous', 'An account to manage your appointment')}</h2>
                    <p className="text-sm text-muted">{t('Votre créneau est mémorisé : connectez-vous ou créez un compte gratuit pour le valider, le modifier ou l’annuler facilement.', 'Your slot is saved: sign in or create a free account to confirm, change or cancel it easily.')}</p>
                    <div className="flex flex-wrap justify-center gap-3">
                      <Link href={`/connexion?next=${encodeURIComponent(next)}`} className="btn btn-primary">{t('Se connecter', 'Sign in')}</Link>
                      <Link href={`/inscription?next=${encodeURIComponent(next)}`} className="btn btn-outline">{t('Créer mon compte', 'Create my account')}</Link>
                    </div>
                  </div>
                ) : !result ? (
                  <>
                    <div className="card space-y-4 p-5 sm:p-6">
                      <h2 className="font-heading text-xl font-semibold">{t('Quelques précisions', 'A few details')}</h2>
                      <Field label={t('Téléphone', 'Phone')} hint={t('Pour vous joindre en cas d’imprévu.', 'To reach you if anything comes up.')}>
                        <Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" />
                      </Field>
                      <Field label={t('Message pour la coiffeuse (facultatif)', 'Message for the stylist (optional)')}>
                        <Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} placeholder={t('Longueur souhaitée, allergies, précisions…', 'Desired length, allergies, details…')} />
                      </Field>
                      <div>
                        <p className="label">{t('Photos d’inspiration (jusqu’à 4)', 'Inspiration photos (up to 4)')}</p>
                        <div className="flex flex-wrap gap-2">
                          {photos.map((u) => (
                            <div key={u} className="relative h-20 w-20 overflow-hidden rounded-2xl bg-soft">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={u} alt="" className="h-full w-full object-cover" />
                              <button type="button" onClick={() => setPhotos((p) => p.filter((x) => x !== u))} className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-black/60 text-white" aria-label={t('Retirer', 'Remove')}><X className="h-3 w-3" /></button>
                            </div>
                          ))}
                          {photos.length < 4 && (
                            <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} className="grid h-20 w-20 place-items-center rounded-2xl border border-dashed border-line text-muted transition hover:border-primary hover:text-primary">
                              {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Camera className="h-5 w-5" />}
                            </button>
                          )}
                          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/heic" multiple hidden onChange={(e) => upload(e.target.files)} />
                        </div>
                      </div>
                    </div>
                    {service.instructions && <p className="rounded-2xl bg-soft p-4 text-sm"><strong>{t('À savoir : ', 'Good to know: ')}</strong>{L(service.instructions)}</p>}
                    {/* Paiement : la cliente choisit — sur place (gratuit), acompte du montant de son choix, ou totalité */}
                    {q && price > 0 && (
                      <div className="card space-y-4 p-5">
                        <div>
                          <h3 className="flex items-center gap-2 font-heading text-lg font-semibold"><CreditCard className="h-5 w-5 text-primary" />{t('Paiement', 'Payment')}</h3>
                          <p className="mt-0.5 text-sm text-muted">{payOnSite ? t('Réservation gratuite : réglez sur place, ou avancez le montant de votre choix en ligne.', 'Free booking: pay on site, or pay any amount you like online now.') : t('Un acompte est demandé pour valider le créneau : vous en choisissez le montant.', 'A deposit is required to secure the slot: you choose the amount.')}</p>
                        </div>
                        <div role="radiogroup" aria-label={t('Mode de paiement', 'Payment method')} className={cx('grid gap-2.5', payOnSite ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
                          {[
                            ...(payOnSite ? [{ v: 'ON_SITE' as const, icon: Gift, title: t('Payer sur place', 'Pay on site'), amount: t('0 € maintenant', '€0 now'), note: t('Réservation gratuite', 'Free booking') }] : []),
                            { v: 'DEPOSIT' as const, icon: Wallet, title: t('Verser un acompte', 'Pay a deposit'), amount: money(effectiveChoice === 'DEPOSIT' && depositCents > 0 ? depositCents : q.depositCents), note: t('Montant au choix', 'Amount of your choice') },
                            { v: 'FULL' as const, icon: CircleDollarSign, title: t('Payer la totalité', 'Pay in full'), amount: money(price), note: t('Rien à régler le jour J', 'Nothing to pay on the day') },
                          ].map((o) => {
                            const on = effectiveChoice === o.v;
                            return (
                              <button key={o.v} type="button" role="radio" aria-checked={on} onClick={() => setChoice(o.v)}
                                className={cx('relative flex items-center gap-3 rounded-2xl border p-3.5 pr-10 text-left transition sm:flex-col sm:items-start sm:gap-1.5 sm:p-4', on ? 'border-primary bg-primary/5 ring-2 ring-primary/30' : 'border-line hover:border-primary/50')}>
                                <span className={cx('grid h-10 w-10 shrink-0 place-items-center rounded-full transition-colors sm:h-9 sm:w-9', on ? 'bg-primary text-on-primary' : 'bg-soft text-primary')}><o.icon className="h-[1.1rem] w-[1.1rem]" /></span>
                                <span className="min-w-0 flex-1">
                                  <span className="block font-medium leading-tight">{o.title}</span>
                                  <span className="block font-heading text-lg font-semibold text-primary sm:text-xl">{o.amount}</span>
                                  <span className="block text-xs text-muted">{o.note}</span>
                                </span>
                                <span className={cx('absolute right-3 top-3 grid h-5 w-5 place-items-center rounded-full border transition', on ? 'border-primary bg-primary text-on-primary' : 'border-line')}>{on && <Check className="h-3 w-3" />}</span>
                              </button>
                            );
                          })}
                        </div>
                        <AnimatePresence initial={false}>
                          {effectiveChoice === 'DEPOSIT' && (
                            <motion.div key="deposit" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                              <div className="space-y-3 rounded-2xl bg-soft/70 p-4">
                                <label htmlFor="deposit-amount" className="label !mb-0">{t('Montant de votre acompte', 'Your deposit amount')}</label>
                                <div className="flex flex-wrap items-center gap-2">
                                  <div className="relative w-36">
                                    <input id="deposit-amount" inputMode="decimal" autoComplete="off" value={depositText} onChange={(e) => setDepositText(e.target.value)} onBlur={() => { if (typedDeposit !== null && typedDeposit > 0) setDepositText(eurosText(Math.min(price, typedDeposit))); }}
                                      aria-invalid={!!depositError} className={cx('input !pr-9 text-lg font-semibold tabular-nums', depositError && '!border-bad')} />
                                    <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 font-semibold text-muted">€</span>
                                  </div>
                                  {quickAmounts.map((a) => (
                                    <button key={a.key} type="button" onClick={() => setDepositText(eurosText(a.cents))}
                                      className={cx('rounded-full border px-3 py-1.5 text-xs font-medium transition', typedDeposit === a.cents ? 'border-primary bg-primary text-on-primary' : 'border-line bg-canvas hover:border-primary hover:text-primary')}>
                                      {a.label} · {money(a.cents)}
                                    </button>
                                  ))}
                                </div>
                                {price > minDeposit && (
                                  <input type="range" aria-label={t('Ajuster l’acompte', 'Adjust the deposit')} min={minDeposit} max={price} step={100} value={Math.min(price, Math.max(minDeposit, typedDeposit ?? minDeposit))} onChange={(e) => setDepositText(eurosText(Number(e.target.value)))} className="w-full accent-[var(--c-primary)]" />
                                )}
                                {depositError ? (
                                  <p className="text-sm font-medium text-bad">{depositError}</p>
                                ) : (
                                  <p className="text-sm text-muted">
                                    {dueNow >= price
                                      ? t('Ce montant couvre toute la prestation : rien à régler le jour J.', 'This covers the whole service: nothing to pay on the day.')
                                      : <>{t('Reste à régler sur place :', 'Left to pay on site:')} <strong className="text-ink">{money(balance)}</strong> · {t(`minimum ${money(minDeposit)}`, `minimum ${money(minDeposit)}`)}</>}
                                  </p>
                                )}
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    )}
                    <div className="card space-y-2 p-5">
                      <Checkbox checked={terms} onChange={setTerms} label={<span>{t("J'accepte les ", 'I accept the ')}<Link href="/conditions-rendez-vous" target="_blank" className="text-primary underline">{t('conditions de rendez-vous', 'appointment terms')}</Link>{t(' (acompte, annulation).', ' (deposit, cancellation).')}</span>} />
                    </div>
                    {error && <p className="rounded-2xl border border-bad/30 bg-bad/10 px-4 py-3 text-sm text-bad">{error}</p>}
                    <div className="flex gap-3">
                      <Button variant="outline" icon={ArrowLeft} onClick={() => go('slot')}>{t('Retour', 'Back')}</Button>
                      <Button className="flex-1 !py-3.5 sm:flex-none" disabled={!terms || !!depositError} loading={create.isPending} onClick={() => { setError(null); create.mutate(); }}>
                        {dueNow > 0 ? (dueNow >= price ? t(`Réserver · payer ${money(dueNow)}`, `Book · pay ${money(dueNow)}`) : t(`Réserver · acompte ${money(dueNow)}`, `Book · ${money(dueNow)} deposit`)) : t('Réserver gratuitement', 'Book for free')}
                      </Button>
                    </div>
                  </>
                ) : (
                  <div className="card space-y-4 p-5 sm:p-6">
                    <h2 className="flex items-center gap-2 font-heading text-xl font-semibold"><CreditCard className="h-5 w-5 text-primary" />{result.appointment.paymentMode === 'FULL' ? t('Paiement de votre rendez-vous', 'Pay for your appointment') : t('Acompte de réservation', 'Booking deposit')}</h2>
                    {result.payment.expiresAt && (
                      <p className="flex items-center gap-2 rounded-2xl bg-warn/10 px-4 py-2.5 text-sm">
                        <Timer className="h-4 w-4 text-warn" />
                        {t('Créneau réservé pendant ', 'Slot held for ')}
                        <strong><Countdown until={result.payment.expiresAt} onExpire={() => { setResult(null); setError(t('Le délai de paiement est dépassé : le créneau a été libéré. Choisissez-en un nouveau.', 'Payment time expired and the slot was released. Please pick a new one.')); update({ start: null }); go('slot'); }} /></strong>
                      </p>
                    )}
                    {result.payment.clientSecret && result.payment.publishableKey ? (
                      <StripePay clientSecret={result.payment.clientSecret} publishableKey={result.payment.publishableKey} stripeAccount={result.payment.stripeAccount} returnUrl={`${window.location.origin}/compte/rendez-vous/${result.appointment.id}`} amountLabel={money(result.appointment.depositCents)} email={user?.email} onPaid={() => setDone(true)} />
                    ) : (
                      <div className="space-y-3 rounded-2xl border border-dashed border-warn/50 bg-warn/5 p-4">
                        <p className="flex items-center gap-2 text-sm font-medium"><FlaskConical className="h-4 w-4 text-warn" />{t('Mode test : aucun paiement réel', 'Test mode: no real payment')}</p>
                        <p className="text-sm text-muted">{t(`Le paiement de ${money(result.appointment.depositCents)} est simulé pour la démonstration : aucune carte n’est débitée.`, `The ${money(result.appointment.depositCents)} payment is simulated for the demo: no card is charged.`)}</p>
                        <Button onClick={() => simulate.mutate()} loading={simulate.isPending}>{result.appointment.paymentMode === 'FULL' ? t(`Simuler le paiement de ${money(result.appointment.depositCents)}`, `Simulate the ${money(result.appointment.depositCents)} payment`) : t("Simuler le paiement de l'acompte", 'Simulate the deposit payment')}</Button>
                      </div>
                    )}
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Récapitulatif */}
        {step !== 'service' && service && (
          <aside className="lg:sticky lg:top-24 lg:self-start">
            <div className="card overflow-hidden">
              {service.images[0] && <div className="aspect-[16/9]"><Picture image={service.images[0]} alt={L(service.name)} fit="contain" className="h-full w-full" sizes="352px" /></div>}
              <div className="space-y-3 p-5">
                <h3 className="font-heading text-lg font-semibold">{L(service.name)}</h3>
                {!!q?.options.length && (
                  <ul className="space-y-1 text-sm text-muted">
                    {q.options.map((o) => (<li key={o.id} className="flex justify-between"><span>+ {L(o.name)}</span>{o.priceCents > 0 && <span>{money(o.priceCents)}</span>}</li>))}
                  </ul>
                )}
                <dl className="space-y-2 border-t border-line pt-3 text-sm">
                  <div className="flex justify-between"><dt className="flex items-center gap-1.5 text-muted"><Clock className="h-4 w-4" />{t('Durée', 'Duration')}</dt><dd>{duration(q?.durationMinutes ?? service.durationMinutes)}</dd></div>
                  {start && <div className="flex justify-between gap-3"><dt className="flex items-center gap-1.5 text-muted"><CalendarDays className="h-4 w-4" />{t('Le', 'On')}</dt><dd className="text-right">{dateTime(start)}</dd></div>}
                  <div className="flex justify-between border-t border-line pt-2 font-semibold"><dt>{t('Prix', 'Price')}</dt><dd className="text-primary">{money(q?.priceCents ?? service.priceCents)}</dd></div>
                  <div className="flex items-center justify-between gap-2 text-muted"><dt>{t('Mode', 'Mode')}</dt><dd><PaymentModeBadge mode={mode} /></dd></div>
                  {dueNow > 0 ? (<>
                    <div className="flex justify-between text-muted"><dt>{dueNow >= price ? t('À régler maintenant', 'Pay now') : t('Acompte à régler', 'Deposit due')}</dt><dd>{money(dueNow)}</dd></div>
                    {balance > 0 && <div className="flex justify-between text-muted"><dt>{t('Reste sur place', 'Balance on site')}</dt><dd>{money(balance)}</dd></div>}
                  </>) : price > 0 && <div className="flex justify-between text-muted"><dt>{t('À régler sur place', 'Pay on site')}</dt><dd>{money(price)}</dd></div>}
                </dl>
                <p className="flex items-start gap-2 rounded-2xl bg-soft p-3 text-xs text-muted"><Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />{t(`Annulation gratuite jusqu’à ${site?.booking.cancelNoticeHours ?? 48} h avant le rendez-vous.`, `Free cancellation up to ${site?.booking.cancelNoticeHours ?? 48} h before.`)}</p>
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
