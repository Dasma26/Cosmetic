'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDown, ArrowRight, BadgeCheck, Check, Clock, CreditCard, Handshake, Images, MapPin, PackageCheck, Percent, Repeat, Send, Sparkles, Truck, type LucideIcon } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { CHANNELS, COUNTRIES, sortTiers, tierFor, type ResellerProfile, type ResellerProgram } from '@/lib/reseller';
import { Button } from '@/components/ui/button';
import { ErrorState, PageLoader } from '@/components/ui/feedback';
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form';
import { usePageMeta } from '../use-page-meta';

const ICONS: Record<string, LucideIcon> = { percent: Percent, images: Images, sparkles: Sparkles, map: MapPin, repeat: Repeat };

const appear = (i = 0) => ({ initial: { opacity: 0, y: 24 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: '-40px' }, transition: { delay: i * 0.07, type: 'spring' as const, stiffness: 220, damping: 24 } });

type Program = Extract<ResellerProgram, { enabled: true }>;

export function ResellerProgramPage() {
  const { t } = useI18n();
  usePageMeta(t('Devenir revendeur', 'Become a reseller'), t('Revendez Les Soins Dasma avec un prix vendeur fixe sur chaque produit.', 'Resell Les Soins Dasma with a fixed trade price on every product.'));
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['reseller', 'program'], queryFn: () => api.get<ResellerProgram>('/reseller/program') });

  if (isLoading) return <PageLoader />;
  if (isError || !data) return <div className="mx-auto max-w-xl px-4 py-16"><ErrorState onRetry={() => refetch()} /></div>;
  if (!data.enabled)
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <Handshake className="mx-auto mb-4 h-12 w-12 text-primary" />
        <h1 className="text-2xl font-semibold">{t('Les inscriptions revendeurs sont fermées', 'Reseller applications are closed')}</h1>
        <p className="mt-3 text-muted">{t('Contactez-nous pour toute question.', 'Contact us with any question.')}</p>
        <Link href="/contact" className="btn btn-primary mt-6">{t('Nous contacter', 'Contact us')}</Link>
      </div>
    );
  return <Content program={data} />;
}

function Content({ program }: { program: Program }) {
  const { t, L, money } = useI18n();
  const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const conditions = [
    { icon: PackageCheck, label: t(`1re commande : dès ${program.firstOrderMinQty} articles`, `First order: from ${program.firstOrderMinQty} items`) },
    { icon: Repeat, label: t(`Ensuite : dès ${program.reorderMinQty} articles`, `Then: from ${program.reorderMinQty} items`) },
    { icon: CreditCard, label: t('Paiement avant expédition', 'Payment before shipping') },
    ...(program.shippingMode === 'CUSTOM' ? [{ icon: Truck, label: t(`Livraison offerte dès ${money(program.freeShippingFromCents)}`, `Free shipping from ${money(program.freeShippingFromCents)}`) }] : []),
    ...(program.shippingMode === 'PAID' ? [{ icon: Truck, label: t('Livraison à la charge du revendeur', 'Shipping paid by the reseller') }] : []),
  ];
  const steps = [
    [t('Votre demande', 'Your application'), t('Vous remplissez le formulaire ci-dessous.', 'Fill in the form below.')],
    [t('Échange avec nous', 'A conversation'), t('Nous discutons ensemble de votre activité et de vos besoins.', 'We discuss your business and needs together.')],
    [t('Validation', 'Approval'), t('Votre espace revendeur est activé et vous recevez un e-mail.', 'Your reseller area opens and you get an email.')],
    [t('Vous commandez', 'You order'), t('Le prix vendeur s’applique automatiquement dans votre panier.', 'Your trade price applies automatically in your cart.')],
  ];

  return (
    <div className="overflow-hidden">
      {/* Accroche */}
      <section className="relative bg-surface">
        <motion.div aria-hidden className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-primary/15 blur-3xl" animate={{ x: [0, 40, 0], y: [0, 24, 0] }} transition={{ duration: 12, repeat: Infinity, ease: 'easeInOut' }} />
        <motion.div aria-hidden className="pointer-events-none absolute -bottom-28 -right-20 h-80 w-80 rounded-full bg-primary/10 blur-3xl" animate={{ x: [0, -36, 0], y: [0, -20, 0] }} transition={{ duration: 14, repeat: Infinity, ease: 'easeInOut' }} />
        <div className="relative mx-auto max-w-4xl px-4 py-7 text-center sm:px-6 sm:py-14">
          <motion.span initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} className="chip border-primary/30 bg-canvas text-primary">
            <Handshake className="mr-1 h-3.5 w-3.5" />
            {t('Programme revendeurs', 'Reseller programme')}
          </motion.span>
          <motion.h1 initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }} className="mt-3 text-[1.65rem] font-semibold leading-tight sm:text-4xl">
            {t('Devenez revendeur', 'Become a reseller')}
          </motion.h1>
          <motion.p initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.16 }} className="mx-auto mt-2 max-w-2xl text-sm text-muted sm:mt-3 sm:text-base">
            {L(program.intro)}
          </motion.p>
          <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.24 }} className="mt-5 grid grid-cols-2 gap-2 sm:flex sm:justify-center sm:gap-3">
            <Button icon={Send} className="!px-2 !text-[13px] sm:!px-5 sm:!text-sm" onClick={() => scrollTo('demande')}>{t('Faire ma demande', 'Apply now')}</Button>
            <Button variant="outline" icon={ArrowDown} className="!px-2 !text-[13px] sm:!px-5 sm:!text-sm" onClick={() => scrollTo('simulateur')}>{t('Estimer mon gain', 'Estimate my savings')}</Button>
          </motion.div>
          <ul className="mt-5 flex flex-wrap justify-center gap-1.5 sm:gap-2">
            {conditions.map((c, i) => (
              <motion.li key={c.label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 + i * 0.06 }} className="flex items-center gap-1.5 rounded-full border border-line bg-canvas px-2.5 py-1.5 text-xs sm:px-3.5 sm:text-sm">
                <c.icon className="h-3.5 w-3.5 shrink-0 text-primary" />
                {c.label}
              </motion.li>
            ))}
          </ul>
        </div>
      </section>

      <Simulator program={program} />

      {/* Avantages */}
      <section className="mx-auto max-w-6xl px-4 py-7 sm:px-6 sm:py-12">
        <h2 className="text-center text-lg font-semibold sm:text-2xl">{t('Vos avantages', 'What you get')}</h2>
        <div className="mt-4 grid gap-2.5 sm:mt-6 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
          {program.advantages.map((a, i) => {
            const Icon = ICONS[a.icon] ?? BadgeCheck;
            return (
              <motion.article key={i} {...appear(i)} whileHover={{ y: -5 }} className="card group relative overflow-hidden p-4">
                <span aria-hidden className="absolute -right-8 -top-8 h-24 w-24 rounded-full bg-primary/8 transition-transform duration-500 group-hover:scale-150" />
                <span className="relative grid h-9 w-9 place-items-center rounded-xl bg-primary/12 text-primary transition-transform duration-300 group-hover:rotate-6">
                  <Icon className="h-4.5 w-4.5" />
                </span>
                <h3 className="relative mt-2.5 text-[15px] font-semibold">{L(a.title)}</h3>
                <p className="relative mt-1 text-[13px] text-muted sm:text-sm">{L(a.text)}</p>
              </motion.article>
            );
          })}
        </div>
      </section>

      {/* Étapes */}
      <section className="bg-surface">
        <div className="mx-auto max-w-5xl px-4 py-7 sm:px-6 sm:py-12">
          <h2 className="text-center text-lg font-semibold sm:text-2xl">{t('Comment ça marche', 'How it works')}</h2>
          <ol className="mt-4 grid gap-2.5 sm:mt-6 md:grid-cols-4 md:gap-4">
            {steps.map(([title, text], i) => (
              <motion.li key={title} {...appear(i)} className="card flex gap-3 p-3.5 md:flex-col md:p-4">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary text-sm font-semibold text-on-primary">{i + 1}</span>
                <div>
                  <h3 className="text-sm font-semibold">{title}</h3>
                  <p className="mt-0.5 text-[13px] text-muted">{text}</p>
                </div>
              </motion.li>
            ))}
          </ol>
        </div>
      </section>

      <Application program={program} />
    </div>
  );
}

/** Prix vendeur fixe + curseur : la personne voit son économie estimée, sans paliers ni calcul compliqué */
function Simulator({ program }: { program: Program }) {
  const { t, L, money } = useI18n();
  const tiers = sortTiers(program.tiers);
  const top = tiers[tiers.length - 1]?.minQty ?? 0;
  const max = Math.max(Math.ceil(Math.max(program.firstOrderMinQty * 3, top * 1.5) / 10) * 10, program.firstOrderMinQty + 10);
  const [qty, setQty] = useState(program.firstOrderMinQty);
  const [first, setFirst] = useState(true);
  const minQty = first ? program.firstOrderMinQty : program.reorderMinQty;
  const active = qty >= minQty;
  const percent = program.savingPercent ?? 0;
  const publicTotal = qty * program.averagePriceCents;
  const discount = Math.round((publicTotal * percent) / 100);
  // Palier : remise supplémentaire sur le total déjà réduit par les prix vendeur
  const { reached, next } = tierFor(tiers, qty);
  const tier = active ? reached : null;
  const tierDiscount = tier ? Math.round(((publicTotal - discount) * tier.percent) / 100) : 0;
  const saved = discount + tierDiscount;

  return (
    <section id="simulateur" className="mx-auto max-w-3xl scroll-mt-20 px-4 py-6 sm:px-6 sm:py-12">
      <h2 className="text-center text-lg font-semibold leading-snug sm:text-2xl">{tiers.length ? t('Plus vous commandez, plus vous économisez', 'The more you order, the more you save') : t('Un prix vendeur fixe sur chaque produit', 'A fixed trade price on every product')}</h2>
      <p className="mx-auto mt-1.5 max-w-xl text-center text-[13px] text-muted sm:text-sm">
        {tiers.length ? t('Un prix vendeur sur chaque produit dès le minimum de commande, puis une remise supplémentaire selon la quantité.', 'A trade price on every product from the minimum order, then an extra discount based on the quantity.') : t('Même prix quelle que soit la quantité : il suffit d’atteindre le minimum de commande.', 'Same price whatever the quantity: just reach the minimum order.')}
      </p>

      <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-3">
        {[
          { label: t('1re commande', 'First order'), value: String(program.firstOrderMinQty), unit: t('articles min.', 'items min.') },
          { label: t('Ensuite', 'Then'), value: String(program.reorderMinQty), unit: t('articles min.', 'items min.') },
          { label: t('Votre prix', 'Your price'), value: program.savingPercent ? `−${program.savingPercent}%` : t('Pro', 'Trade'), unit: program.savingPercent ? t('en moyenne', 'on average') : t('sur chaque produit', 'on every product') },
        ].map((c, i) => (
          <motion.div key={c.label} {...appear(i)} className={cx('min-w-0 rounded-2xl border px-1 py-3 text-center [container-type:inline-size] sm:py-4', i === 2 ? 'border-primary bg-primary text-on-primary shadow-lg' : 'border-line bg-canvas')}>
            <span className="block truncate text-[clamp(0.55rem,11cqw,0.75rem)] font-semibold uppercase tracking-wide opacity-80">{c.label}</span>
            <span className="mt-1 block whitespace-nowrap font-heading text-[clamp(1rem,26cqw,1.9rem)] font-semibold leading-none">{c.value}</span>
            <span className="mt-1.5 block text-[clamp(0.55rem,11cqw,0.75rem)] leading-tight opacity-80">{c.unit}</span>
          </motion.div>
        ))}
      </div>

      {/* Paliers définis par la boutique : tous sur une seule ligne, quel que soit leur nombre */}
      {tiers.length > 0 && (
        <div className={cx('mt-2 grid sm:mt-3 sm:gap-3', tiers.length > 4 ? 'gap-1' : 'gap-2')} style={{ gridTemplateColumns: `repeat(${tiers.length}, minmax(0, 1fr))` }}>
          {tiers.map((tr, i) => {
            const on = tier?.id === tr.id;
            return (
              <motion.button
                key={tr.id}
                type="button"
                {...appear(i)}
                whileTap={{ scale: 0.96 }}
                onClick={() => setQty(Math.max(tr.minQty, minQty))}
                aria-pressed={on}
                className={cx('relative min-w-0 rounded-2xl border px-1 py-2.5 text-center transition-colors [container-type:inline-size] sm:py-4', on ? 'border-primary bg-primary text-on-primary shadow-lg' : 'border-line bg-canvas hover:border-primary/50')}
              >
                <span className="block truncate text-[clamp(0.5rem,11cqw,0.75rem)] font-semibold uppercase tracking-wide opacity-80">{L(tr.name)}</span>
                <span className="mt-1 block whitespace-nowrap font-heading text-[clamp(0.9rem,25cqw,1.9rem)] font-semibold leading-none">+{tr.percent}%</span>
                <span className="mt-1.5 block text-[clamp(0.55rem,11cqw,0.75rem)] leading-tight opacity-80">{t(`dès ${tr.minQty} art.`, `from ${tr.minQty} pcs`)}</span>
                {on && <motion.span layoutId="tier-check" className="absolute -right-1 -top-1.5 grid h-4 w-4 place-items-center rounded-full bg-on-primary text-primary shadow ring-1 ring-primary sm:h-5 sm:w-5"><Check className="h-3 w-3" /></motion.span>}
              </motion.button>
            );
          })}
        </div>
      )}

      <motion.div {...appear(1)} className="card mt-3 p-4 sm:mt-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="sim-qty" className="text-sm font-medium">{t('Ma commande', 'My order')}</label>
          <div className="inline-flex rounded-full border border-line p-0.5 text-xs sm:text-sm">
            {[true, false].map((v) => (
              <button key={String(v)} type="button" onClick={() => setFirst(v)} className={cx('rounded-full px-2.5 py-1.5 font-medium transition-colors sm:px-3', first === v ? 'bg-primary text-on-primary' : 'text-muted')}>
                {v ? t('La première', 'First one') : t('Les suivantes', 'Next ones')}
              </button>
            ))}
          </div>
        </div>
        <p className="mt-2 text-center">
          <span className="font-heading text-2xl font-semibold text-primary sm:text-3xl">{qty}</span> <span className="text-sm text-muted">{t('articles', 'items')}</span>
        </p>
        <input id="sim-qty" type="range" min={1} max={max} value={qty} onChange={(e) => setQty(Number(e.target.value))} className="mt-1 w-full accent-[var(--c-primary)]" />
        <AnimatePresence mode="wait">
          <motion.div key={`${active}-${tier?.id ?? ''}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className={cx('mt-2 rounded-2xl p-3 text-center', active ? 'bg-ok/10' : 'bg-soft')}>
            {active ? (
              <>
                <p className="flex items-center justify-center gap-1.5 text-base font-semibold text-ok">
                  <Check className="h-4 w-4" />
                  {tier ? t(`Prix vendeur + ${L(tier.name)} (+${tier.percent} %)`, `Trade price + ${L(tier.name)} (+${tier.percent}%)`) : t('Prix vendeur débloqué', 'Trade price unlocked')}
                </p>
                {program.averagePriceCents > 0 && saved > 0 && (
                  <p className="mt-0.5 text-xs text-muted sm:text-sm">
                    {t('Soit environ', 'About')} <strong className="text-ink">{money(publicTotal - saved)}</strong> {t('au lieu de', 'instead of')} <s>{money(publicTotal)}</s> · {t('vous économisez', 'you save')} <strong className="text-ok">{money(saved)}</strong>
                  </p>
                )}
                {next && <p className="mt-1 text-xs font-medium sm:text-sm">{t(`Encore ${next.minQty - qty} article(s) pour ${L(next.name)} (+${next.percent} %).`, `${next.minQty - qty} more item(s) for ${L(next.name)} (+${next.percent}%).`)}</p>}
              </>
            ) : (
              <p className="text-sm font-medium">{t(`Encore ${minQty - qty} article(s) pour débloquer le prix vendeur.`, `${minQty - qty} more item(s) to unlock the trade price.`)}</p>
            )}
          </motion.div>
        </AnimatePresence>
        {program.averagePriceCents > 0 && (percent > 0 || tiers.length > 0) && <p className="mt-2 text-center text-[11px] leading-snug text-muted sm:text-xs">{t(`Estimation sur un prix public moyen de ${money(program.averagePriceCents)} par article, hors livraison. Le prix vendeur exact est indiqué sur chaque produit une fois votre espace ouvert.`, `Estimate based on an average retail price of ${money(program.averagePriceCents)} per item, shipping not included. The exact trade price is shown on each product once your area is open.`)}</p>}
      </motion.div>
    </section>
  );
}

function Application({ program }: { program: Program }) {
  const { status, user, isAdmin } = useAuth();
  const { t } = useI18n();
  const mine = useQuery({
    queryKey: ['account', 'reseller', user?.id],
    queryFn: () => api.get<{ profile: ResellerProfile | null }>('/account/reseller'),
    enabled: status === 'authenticated' && !isAdmin,
  });
  const profile = mine.data?.profile ?? null;

  return (
    <section id="demande" className="mx-auto max-w-2xl scroll-mt-20 px-4 py-7 sm:px-6 sm:py-12">
      <h2 className="text-center text-lg font-semibold sm:text-2xl">{t('Ma demande', 'My application')}</h2>
      {status === 'loading' || (mine.isLoading && mine.fetchStatus !== 'idle') ? (
        <PageLoader />
      ) : isAdmin ? (
        <p className="card-soft mt-6 p-5 text-center text-sm text-muted">{t('Vous êtes connectée avec un compte de l’équipe : les demandes se gèrent dans l’administration.', 'You are signed in with a team account: applications are managed in the admin area.')} <Link href="/admin/revendeurs" className="font-medium text-primary underline">{t('Voir les revendeurs', 'See resellers')}</Link></p>
      ) : profile && profile.status !== 'REJECTED' ? (
        <motion.div {...appear()} className="card mt-6 p-6 text-center">
          {profile.status === 'APPROVED' ? <BadgeCheck className="mx-auto h-12 w-12 text-ok" /> : <Clock className="mx-auto h-12 w-12 text-primary" />}
          <p className="mt-3 text-base font-semibold">
            {profile.status === 'APPROVED' ? t('Vous êtes déjà revendeur', 'You are already a reseller') : profile.status === 'PENDING' ? t('Votre demande est à l’étude', 'Your application is being reviewed') : t('Votre accès revendeur est suspendu', 'Your reseller access is suspended')}
          </p>
          <p className="mt-1 text-sm text-muted">{profile.companyName}</p>
          {profile.status === 'APPROVED' ? (
            <Link href="/compte/revendeur" className="btn btn-primary mt-5">
              {t('Ouvrir mon espace revendeur', 'Open my reseller area')}
              <ArrowRight className="h-4 w-4" />
            </Link>
          ) : profile.status === 'PENDING' ? (
            <p className="mx-auto mt-3 max-w-sm rounded-2xl bg-soft p-3 text-sm text-muted">{t('Votre espace revendeur s’ouvrira dès que nous aurons validé votre demande. Vous recevrez un e-mail.', 'Your reseller area opens once we approve your application. You will receive an email.')}</p>
          ) : (
            <Link href="/contact" className="btn btn-outline mt-5">{t('Nous contacter', 'Contact us')}</Link>
          )}
        </motion.div>
      ) : (
        <ApplyForm program={program} />
      )}
    </section>
  );
}

function ApplyForm({ program }: { program: Program }) {
  const { t, locale } = useI18n();
  const { user, status } = useAuth();
  const qc = useQueryClient();
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', phone: '', companyName: '', country: 'FR', siret: '', line1: '', postalCode: '', city: '', salesChannel: 'SALON', volumeEstimate: '', message: '', faxNumber: '' });
  const [accept, setAccept] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  // Personne connectée : ses coordonnées sont préremplies
  useEffect(() => {
    if (user) setForm((f) => ({ ...f, firstName: f.firstName || (user.firstName ?? ''), lastName: f.lastName || (user.lastName ?? ''), email: user.email, phone: f.phone || (user.phone ?? '') }));
  }, [user]);

  // Tranches de volume du formulaire : celles des paliers de la boutique s'il y en a, sinon des multiples du minimum
  const f = program.firstOrderMinQty;
  const tiers = sortTiers(program.tiers);
  const volumes = tiers.length
    ? [
        t(`Moins de ${tiers[0].minQty} articles par commande`, `Under ${tiers[0].minQty} items per order`),
        ...tiers.map((tr, i) => {
          const nx = tiers[i + 1];
          return nx ? t(`${tr.minQty} à ${nx.minQty - 1} articles par commande`, `${tr.minQty} to ${nx.minQty - 1} items per order`) : t(`${tr.minQty} articles ou plus par commande`, `${tr.minQty}+ items per order`);
        }),
      ]
    : [
        t(`${f} à ${f * 2 - 1} articles par commande`, `${f} to ${f * 2 - 1} items per order`),
        t(`${f * 2} à ${f * 5 - 1} articles par commande`, `${f * 2} to ${f * 5 - 1} items per order`),
        t(`${f * 5} articles ou plus par commande`, `${f * 5}+ items per order`),
      ];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!accept) return setError(t('Merci d’accepter les conditions de vente revendeurs.', 'Please accept the reseller terms.'));
    setSending(true);
    try {
      await api.post('/reseller/apply', { ...form, acceptTerms: true, locale });
      setSent(true);
      qc.invalidateQueries({ queryKey: ['account', 'reseller'] });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSending(false);
    }
  };

  if (sent)
    return (
      <motion.div initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} className="card mt-6 p-8 text-center">
        <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 14, delay: 0.1 }} className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-ok/15 text-ok">
          <Check className="h-8 w-8" />
        </motion.span>
        <p className="mt-4 text-lg font-semibold">{t('Demande envoyée', 'Application sent')}</p>
        <p className="mt-2 text-sm text-muted">{t('Merci ! Nous vous contacterons pour en discuter. Surveillez vos e-mails.', 'Thank you! We will contact you to discuss it. Check your inbox.')}</p>
        <Link href="/boutique" className="btn btn-outline mt-5">{t('Voir la boutique', 'Visit the shop')}</Link>
      </motion.div>
    );

  return (
    <motion.form {...appear()} onSubmit={submit} className="card mt-6 space-y-6 p-5 sm:p-7">
      <fieldset className="space-y-4">
        <legend className="mb-3 text-sm font-semibold uppercase tracking-[0.14em] text-primary">{t('Vous', 'You')}</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('Prénom', 'First name')} required><Input required autoComplete="given-name" maxLength={80} value={form.firstName} onChange={set('firstName')} /></Field>
          <Field label={t('Nom', 'Last name')} required><Input required autoComplete="family-name" maxLength={80} value={form.lastName} onChange={set('lastName')} /></Field>
          <Field label="E-mail" required hint={status === 'authenticated' ? t('Adresse de votre compte', 'Your account address') : undefined}>
            <Input required type="email" autoComplete="email" readOnly={status === 'authenticated'} value={form.email} onChange={set('email')} />
          </Field>
          <Field label={t('Téléphone', 'Phone')} required><Input required type="tel" autoComplete="tel" value={form.phone} onChange={set('phone')} /></Field>
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-3 text-sm font-semibold uppercase tracking-[0.14em] text-primary">{t('Votre activité', 'Your business')}</legend>
        <Field label={t('Nom de l’entreprise ou du salon', 'Company or salon name')} required><Input required autoComplete="organization" maxLength={120} value={form.companyName} onChange={set('companyName')} /></Field>
        <div>
          <span className="label">{t('Où vendez-vous ?', 'Where do you sell?')}</span>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {Object.entries(CHANNELS).map(([key, label]) => (
              <motion.button key={key} type="button" whileTap={{ scale: 0.95 }} onClick={() => setForm((f) => ({ ...f, salesChannel: key }))} aria-pressed={form.salesChannel === key} className={cx('rounded-2xl border px-3 py-3 text-sm font-medium transition-colors', form.salesChannel === key ? 'border-primary bg-primary/10 text-primary' : 'border-line text-muted hover:border-primary/50')}>
                {t(label.fr, label.en)}
              </motion.button>
            ))}
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('Pays', 'Country')} required>
            <Select value={form.country} onChange={set('country')}>
              {COUNTRIES.map(([code, fr, en]) => <option key={code} value={code}>{t(fr, en)}</option>)}
            </Select>
          </Field>
          <Field label={form.country === 'FR' ? 'SIRET' : t('N° d’immatriculation', 'Registration number')} required={form.country === 'FR'} hint={form.country === 'FR' ? t('14 chiffres', '14 digits') : undefined}>
            <Input required={form.country === 'FR'} inputMode={form.country === 'FR' ? 'numeric' : 'text'} maxLength={30} value={form.siret} onChange={set('siret')} />
          </Field>
        </div>
        <Field label={t('Adresse', 'Address')}><Input autoComplete="street-address" maxLength={160} value={form.line1} onChange={set('line1')} /></Field>
        <div className="grid grid-cols-[2fr_3fr] gap-3">
          <Field label={t('Code postal', 'Postcode')}><Input autoComplete="postal-code" maxLength={12} value={form.postalCode} onChange={set('postalCode')} /></Field>
          <Field label={t('Ville', 'City')} required><Input required autoComplete="address-level2" maxLength={100} value={form.city} onChange={set('city')} /></Field>
        </div>
        <Field label={t('Volume envisagé', 'Expected volume')}>
          <Select value={form.volumeEstimate} onChange={set('volumeEstimate')}>
            <option value="">{t('Je ne sais pas encore', 'Not sure yet')}</option>
            {volumes.map((v) => <option key={v} value={v}>{v}</option>)}
          </Select>
        </Field>
        <Field label={t('Parlez-nous de votre projet', 'Tell us about your project')}><Textarea maxLength={2000} value={form.message} onChange={set('message')} /></Field>
      </fieldset>

      <input type="text" name="faxNumber" tabIndex={-1} autoComplete="off" aria-hidden value={form.faxNumber} onChange={set('faxNumber')} className="absolute -left-[9999px] h-0 w-0 opacity-0" />

      <Checkbox checked={accept} onChange={setAccept} label={<span>{t('J’accepte les ', 'I accept the ')}<Link href={`/${program.termsSlug}`} target="_blank" className="text-primary underline">{t('conditions de vente revendeurs', 'reseller terms of sale')}</Link>.</span>} />
      {error && <p role="alert" className="rounded-2xl bg-bad/10 p-3 text-sm text-bad">{error}</p>}
      <Button type="submit" className="w-full !py-3.5 !text-base" icon={Send} loading={sending}>{t('Envoyer ma demande', 'Send my application')}</Button>
    </motion.form>
  );
}
