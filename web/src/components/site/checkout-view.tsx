'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, Check, CreditCard, FlaskConical, MapPin, Plus, Truck, User } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useCart } from '@/lib/cart';
import { countryName } from '@/lib/countries';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useSite } from '@/lib/theme';
import type { CheckoutResult, ShippingOption } from '@/lib/shop-types';
import type { Address } from '@/lib/types';
import { AddressFields, addressPayload, emptyAddress, type AddressValues } from '@/components/account/address-form';
import { Button } from '@/components/ui/button';
import { EmptyState, PageLoader } from '@/components/ui/feedback';
import { Checkbox, Field, Input, Textarea } from '@/components/ui/form';
import { useToast } from '@/components/ui/toast';
import { OrderSummary, PromoBox } from './cart-view';
import { StripePay } from './stripe-pay';
import { usePageMeta } from './use-page-meta';

type Step = 'info' | 'shipping' | 'pay';
export const LAST_ORDER_KEY = 'dasma-last-order';

const STEPS: { key: Step; icon: typeof User }[] = [
  { key: 'info', icon: User },
  { key: 'shipping', icon: Truck },
  { key: 'pay', icon: CreditCard },
];

function Stepper({ step, onGo }: { step: Step; onGo: (s: Step) => void }) {
  const { t } = useI18n();
  const labels: Record<Step, string> = { info: t('Coordonnées', 'Details'), shipping: t('Livraison', 'Delivery'), pay: t('Paiement', 'Payment') };
  const idx = STEPS.findIndex((s) => s.key === step);
  return (
    <ol className="mb-8 flex items-center gap-2 sm:gap-3">
      {STEPS.map((s, i) => {
        const done = i < idx;
        const current = i === idx;
        return (
          <li key={s.key} className="flex flex-1 items-center gap-2 sm:gap-3">
            <button type="button" disabled={!done} onClick={() => onGo(s.key)} className="flex items-center gap-2 disabled:cursor-default">
              <motion.span animate={{ scale: current ? 1.1 : 1 }} className={cx('grid h-9 w-9 shrink-0 place-items-center rounded-full border text-sm font-semibold transition-colors', done ? 'border-primary bg-primary text-on-primary' : current ? 'border-primary bg-primary/10 text-primary' : 'border-line text-muted')}>
                {done ? <Check className="h-4 w-4" /> : <s.icon className="h-4 w-4" />}
              </motion.span>
              <span className={cx('hidden text-sm font-medium sm:block', current ? 'text-ink' : 'text-muted')}>{labels[s.key]}</span>
            </button>
            {i < STEPS.length - 1 && <span className={cx('h-0.5 flex-1 rounded-full', done ? 'bg-primary' : 'bg-line')} />}
          </li>
        );
      })}
    </ol>
  );
}

const validAddress = (v: AddressValues) => !!(v.firstName.trim() && v.lastName.trim() && v.line1.trim().length >= 3 && v.postalCode.trim().length >= 2 && v.city.trim() && v.phone.trim().length >= 6);

export function CheckoutView() {
  const { t, L, money, locale } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const site = useSite();
  const { status, user } = useAuth();
  const cartCtx = useCart();
  const { cart } = cartCtx;
  usePageMeta(t('Commande', 'Checkout'));

  const [step, setStep] = useState<Step>('info');
  const [email, setEmail] = useState('');
  const [addressId, setAddressId] = useState<string | 'new'>('new');
  const [addr, setAddr] = useState<AddressValues>(emptyAddress());
  const [saveAddress, setSaveAddress] = useState(true);
  const [billingSame, setBillingSame] = useState(true);
  const [billing, setBilling] = useState<AddressValues>(emptyAddress());
  const [rateId, setRateId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [terms, setTerms] = useState(false);
  const [result, setResult] = useState<CheckoutResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isAuth = status === 'authenticated';
  const guestAllowed = site?.checkout.guestCheckout !== false;
  const addresses = useQuery({ queryKey: ['account', 'addresses'], queryFn: () => api.get<Address[]>('/account/addresses'), enabled: isAuth });

  // Pré-remplissage : adresse par défaut, e-mail du compte
  useEffect(() => {
    if (!user) return;
    setEmail(user.email);
    setAddr((a) => (a.firstName ? a : { ...a, civility: user.civility ?? '', firstName: user.firstName ?? '', lastName: user.lastName ?? '', phone: user.phone ?? '' }));
  }, [user]);
  useEffect(() => {
    const list = addresses.data;
    if (!list) return;
    if (!list.length) return setAddressId('new');
    setAddressId((cur) => (cur !== 'new' && list.some((a) => a.id === cur) ? cur : (list.find((a) => a.isDefaultShipping) ?? list[0]).id));
  }, [addresses.data]);

  const selected = addresses.data?.find((a) => a.id === addressId);
  const country = addressId !== 'new' && selected ? selected.country : addr.country;

  const shipping = useMutation({
    mutationFn: () => api.post<ShippingOption[]>('/checkout/shipping-options', addressId !== 'new' && isAuth ? { addressId } : { country }),
    onSuccess: (opts) => {
      if (!opts.length) {
        setError(t('Nous ne livrons pas encore dans ce pays. Contactez-nous pour une solution.', 'We do not deliver to this country yet. Please contact us.'));
        return;
      }
      setError(null);
      setRateId((cur) => (cur && opts.some((o) => o.id === cur) ? cur : opts[0].id));
      setStep('shipping');
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const options = shipping.data ?? [];
  const chosen = options.find((o) => o.id === rateId);

  // Le total change (code promo…) : on recalcule les options pour garder la livraison offerte à jour
  useEffect(() => {
    if (step !== 'info' && cart && !result) shipping.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart?.subtotalAfterDiscountCents]);

  const create = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = {
        email: isAuth ? undefined : email.trim(),
        shippingRateId: rateId,
        customerNote: note.trim() || undefined,
        locale,
        acceptTerms: terms,
        billingSameAsShipping: billingSame,
        ...(addressId !== 'new' && isAuth ? { shippingAddressId: addressId } : { shippingAddress: addressPayload(addr), saveAddress: isAuth && saveAddress }),
        ...(billingSame ? {} : { billingAddress: addressPayload(billing) }),
      };
      return api.post<CheckoutResult>('/checkout', body);
    },
    onSuccess: async (r) => {
      try {
        sessionStorage.setItem(LAST_ORDER_KEY, JSON.stringify({ id: r.order.id, number: r.order.number, email: isAuth ? user?.email : email.trim() }));
      } catch {
        /* ignore */
      }
      if (!r.payment.required) {
        await cartCtx.refresh();
        router.push(`/commande/confirmation?order=${r.order.id}`);
        return;
      }
      setResult(r);
    },
    onError: (e) => setError(errorMessage(e)),
  });

  const simulate = useMutation({
    mutationFn: () => api.post(`/checkout/orders/${result!.order.id}/simulate-payment`),
    onSuccess: async () => {
      await cartCtx.refresh();
      router.push(`/commande/confirmation?order=${result!.order.id}`);
    },
    onError: (e) => toast.error(e),
  });

  const goPaid = async () => {
    await cartCtx.refresh();
    router.push(`/commande/confirmation?order=${result!.order.id}`);
  };

  const infoValid = useMemo(() => {
    const emailOk = isAuth || /^\S+@\S+\.\S+$/.test(email.trim());
    const addrOk = addressId !== 'new' && isAuth ? !!selected : validAddress(addr);
    return emailOk && addrOk;
  }, [isAuth, email, addressId, selected, addr]);

  if (status === 'loading' || (cartCtx.loading && !cart)) return <PageLoader />;
  if (!cart || !cart.lines.length)
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <div className="card">
          <EmptyState title={t('Votre panier est vide', 'Your cart is empty')} action={<Link href="/boutique" className="btn btn-primary">{t('Découvrir la boutique', 'Browse the shop')}</Link>} />
        </div>
      </div>
    );
  if (!isAuth && !guestAllowed)
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <div className="card">
          <EmptyState icon={User} title={t('Connexion requise', 'Sign-in required')} text={t('Connectez-vous ou créez un compte pour passer commande.', 'Sign in or create an account to place an order.')} action={<Link href="/connexion?next=/commande" className="btn btn-primary">{t('Se connecter', 'Sign in')}</Link>} />
        </div>
      </div>
    );

  const shippingCents = chosen?.priceCents ?? null;
  const total = cart.subtotalAfterDiscountCents + (chosen?.priceCents ?? 0);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      <Link href="/panier" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-primary">
        <ArrowLeft className="h-4 w-4" />
        {t('Retour au panier', 'Back to cart')}
      </Link>
      <h1 className="mb-6 font-heading text-4xl font-semibold">{t('Finaliser ma commande', 'Complete my order')}</h1>
      <Stepper step={step} onGo={(s) => !result && setStep(s)} />

      <div className="grid gap-8 lg:grid-cols-[1fr_24rem]">
        <div className="min-w-0">
          <AnimatePresence mode="wait" initial={false}>
            {step === 'info' && (
              <motion.div key="info" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }} className="space-y-6">
                {!isAuth && (
                  <div className="card space-y-4 p-5 sm:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-heading text-xl font-semibold">{t('Vos coordonnées', 'Your details')}</h2>
                      <Link href="/connexion?next=/commande" className="text-sm text-primary hover:underline">
                        {t('Déjà cliente ? Se connecter', 'Already a customer? Sign in')}
                      </Link>
                    </div>
                    <Field label={t('Adresse e-mail', 'Email address')} required hint={t('Pour la confirmation et le suivi de commande.', 'For confirmation and order tracking.')}>
                      <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
                    </Field>
                  </div>
                )}

                <div className="card space-y-4 p-5 sm:p-6">
                  <h2 className="flex items-center gap-2 font-heading text-xl font-semibold">
                    <MapPin className="h-5 w-5 text-primary" />
                    {t('Adresse de livraison', 'Delivery address')}
                  </h2>
                  {isAuth && !!addresses.data?.length && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {addresses.data.map((a) => {
                        const on = addressId === a.id;
                        return (
                          <button key={a.id} type="button" onClick={() => setAddressId(a.id)} className={cx('relative rounded-2xl border p-4 text-left text-sm transition', on ? 'border-primary bg-primary/5 ring-2 ring-primary/30' : 'border-line hover:border-primary')}>
                            {on && <Check className="absolute right-3 top-3 h-4 w-4 text-primary" />}
                            <p className="font-semibold">{a.label || `${a.firstName} ${a.lastName}`}</p>
                            <p className="mt-1 text-muted">
                              {a.firstName} {a.lastName}
                              <br />
                              {a.line1}
                              {a.line2 && `, ${a.line2}`}
                              <br />
                              {a.postalCode} {a.city} · {countryName(a.country, locale)}
                            </p>
                          </button>
                        );
                      })}
                      <button type="button" onClick={() => setAddressId('new')} className={cx('flex items-center justify-center gap-2 rounded-2xl border border-dashed p-4 text-sm transition', addressId === 'new' ? 'border-primary bg-primary/5 text-primary' : 'border-line text-muted hover:border-primary hover:text-primary')}>
                        <Plus className="h-4 w-4" />
                        {t('Nouvelle adresse', 'New address')}
                      </button>
                    </div>
                  )}
                  {(addressId === 'new' || !isAuth) && (
                    <div className="space-y-4">
                      <AddressFields value={addr} onChange={setAddr} withDefaults={false} />
                      {isAuth && <Checkbox checked={saveAddress} onChange={setSaveAddress} label={t('Enregistrer cette adresse dans mon carnet', 'Save this address to my address book')} />}
                    </div>
                  )}
                </div>

                {error && <p className="rounded-2xl border border-bad/30 bg-bad/10 px-4 py-3 text-sm text-bad">{error}</p>}
                <Button className="w-full !py-3.5 !text-base sm:w-auto" disabled={!infoValid} loading={shipping.isPending} onClick={() => shipping.mutate()}>
                  {t('Continuer vers la livraison', 'Continue to delivery')}
                </Button>
              </motion.div>
            )}

            {step === 'shipping' && (
              <motion.div key="shipping" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }} className="space-y-6">
                <div className="card space-y-4 p-5 sm:p-6">
                  <h2 className="font-heading text-xl font-semibold">{t('Mode de livraison', 'Delivery method')}</h2>
                  <div className="space-y-3" role="radiogroup">
                    {options.map((o) => {
                      const on = o.id === rateId;
                      return (
                        <button key={o.id} type="button" role="radio" aria-checked={on} onClick={() => setRateId(o.id)} className={cx('flex w-full items-center gap-4 rounded-2xl border p-4 text-left transition', on ? 'border-primary bg-primary/5 ring-2 ring-primary/30' : 'border-line hover:border-primary')}>
                          <span className={cx('grid h-5 w-5 shrink-0 place-items-center rounded-full border-2', on ? 'border-primary' : 'border-line')}>{on && <span className="h-2.5 w-2.5 rounded-full bg-primary" />}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block font-medium">{L(o.name)}</span>
                            {o.estimate && <span className="text-sm text-muted">{L(o.estimate)}</span>}
                          </span>
                          <span className="font-semibold">{o.free || o.priceCents === 0 ? <span className="text-ok">{t('Offerte', 'Free')}</span> : money(o.priceCents)}</span>
                        </button>
                      );
                    })}
                  </div>
                  <Field label={t('Message pour la boutique (facultatif)', 'Note for the shop (optional)')}>
                    <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
                  </Field>
                </div>
                <div className="flex flex-wrap gap-3">
                  <Button variant="outline" onClick={() => setStep('info')}>{t('Retour', 'Back')}</Button>
                  <Button className="flex-1 sm:flex-none" disabled={!rateId} onClick={() => setStep('pay')}>{t('Continuer vers le paiement', 'Continue to payment')}</Button>
                </div>
              </motion.div>
            )}

            {step === 'pay' && (
              <motion.div key="pay" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }} className="space-y-6">
                {!result ? (
                  <>
                    <div className="card space-y-4 p-5 sm:p-6">
                      <h2 className="font-heading text-xl font-semibold">{t('Vérification', 'Review')}</h2>
                      <dl className="grid gap-4 text-sm sm:grid-cols-2">
                        <div>
                          <dt className="label">{t('Livraison à', 'Deliver to')}</dt>
                          <dd>
                            {selected && addressId !== 'new' ? (
                              <>
                                {selected.firstName} {selected.lastName}, {selected.line1}, {selected.postalCode} {selected.city}
                              </>
                            ) : (
                              <>
                                {addr.firstName} {addr.lastName}, {addr.line1}, {addr.postalCode} {addr.city}
                              </>
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt className="label">{t('Mode', 'Method')}</dt>
                          <dd>{chosen ? `${L(chosen.name)} — ${chosen.priceCents ? money(chosen.priceCents) : t('Offerte', 'Free')}` : '—'}</dd>
                        </div>
                      </dl>
                      <Checkbox checked={billingSame} onChange={setBillingSame} label={t('Adresse de facturation identique', 'Billing address same as delivery')} />
                      {!billingSame && <AddressFields value={billing} onChange={setBilling} withDefaults={false} />}
                    </div>
                    <div className="card space-y-3 p-5 sm:p-6">
                      <Checkbox
                        checked={terms}
                        onChange={setTerms}
                        label={
                          <span className="text-sm">
                            {t("J'ai lu et j'accepte les ", 'I have read and accept the ')}
                            <Link href="/cgv" target="_blank" className="text-primary underline">
                              {t('conditions générales de vente', 'terms of sale')}
                            </Link>
                          </span>
                        }
                      />
                    </div>
                    {error && <p className="rounded-2xl border border-bad/30 bg-bad/10 px-4 py-3 text-sm text-bad">{error}</p>}
                    <div className="flex flex-wrap gap-3">
                      <Button variant="outline" onClick={() => setStep('shipping')}>{t('Retour', 'Back')}</Button>
                      <Button className="flex-1 !py-3.5 !text-base sm:flex-none" disabled={!terms || !rateId || (!billingSame && !validAddress(billing))} loading={create.isPending} onClick={() => { setError(null); create.mutate(); }}>
                        {t(`Payer ${money(total)}`, `Pay ${money(total)}`)}
                      </Button>
                    </div>
                  </>
                ) : (
                  <div className="card space-y-4 p-5 sm:p-6">
                    <h2 className="flex items-center gap-2 font-heading text-xl font-semibold">
                      <CreditCard className="h-5 w-5 text-primary" />
                      {t('Paiement sécurisé', 'Secure payment')}
                    </h2>
                    <p className="text-sm text-muted">{t(`Commande ${result.order.number} — vos articles sont réservés pendant le paiement.`, `Order ${result.order.number} — your items are reserved while you pay.`)}</p>
                    {result.payment.clientSecret && result.payment.publishableKey ? (
                      <StripePay clientSecret={result.payment.clientSecret} publishableKey={result.payment.publishableKey} stripeAccount={result.payment.stripeAccount} returnUrl={`${window.location.origin}/commande/confirmation?order=${result.order.id}`} amountLabel={money(result.order.totalCents)} email={isAuth ? user?.email : email.trim()} onPaid={goPaid} />
                    ) : (
                      <div className="space-y-3 rounded-2xl border border-dashed border-warn/50 bg-warn/5 p-4">
                        <p className="flex items-center gap-2 text-sm font-medium">
                          <FlaskConical className="h-4 w-4 text-warn" />
                          {t('Mode test : aucun paiement réel', 'Test mode: no real payment')}
                        </p>
                        <p className="text-sm text-muted">{t('Stripe n’est pas configuré. Vous pouvez simuler le paiement pour tester la commande.', 'Stripe is not configured. You can simulate the payment to test the order.')}</p>
                        <Button onClick={() => simulate.mutate()} loading={simulate.isPending}>{t('Simuler le paiement', 'Simulate payment')}</Button>
                      </div>
                    )}
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <div className="card divide-y divide-line">
            {cart.lines.map((l) => (
              <div key={l.variantId} className="flex items-center justify-between gap-3 p-3.5 text-sm">
                <span className="min-w-0">
                  <span className="line-clamp-1 font-medium">{L(l.name)}</span>
                  <span className="text-muted">× {l.quantity}</span>
                </span>
                <span className="shrink-0">{money(l.totalCents)}</span>
              </div>
            ))}
          </div>
          {!result && (
            <div className="card p-5">
              <PromoBox cart={cart} />
            </div>
          )}
          <OrderSummary cart={cart} shippingCents={shippingCents} />
        </aside>
      </div>
    </div>
  );
}
