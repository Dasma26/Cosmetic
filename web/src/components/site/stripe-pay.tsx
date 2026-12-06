'use client';

import { useEffect, useRef, useState } from 'react';
import { loadStripe, type Stripe, type StripeElements, type StripePaymentElement } from '@stripe/stripe-js';
import { Lock } from 'lucide-react';
import { useI18n } from '@/lib/i18n';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/feedback';

interface Props {
  clientSecret: string;
  publishableKey: string;
  stripeAccount?: string | null;
  /** Adresse de retour (paiements nécessitant une redirection : 3-D Secure, Klarna…) */
  returnUrl: string;
  amountLabel: string;
  email?: string;
  onPaid: () => void;
}

const cssVar = (name: string, fallback: string) => (typeof window === 'undefined' ? fallback : getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback);

/** Formulaire de paiement Stripe (Payment Element) aux couleurs de la boutique */
export function StripePay({ clientSecret, publishableKey, stripeAccount, returnUrl, amountLabel, email, onPaid }: Props) {
  const { t, locale } = useI18n();
  const mount = useRef<HTMLDivElement>(null);
  const stripeRef = useRef<Stripe | null>(null);
  const elementsRef = useRef<StripeElements | null>(null);
  const [ready, setReady] = useState(false);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let element: StripePaymentElement | null = null;
    let cancelled = false;
    (async () => {
      const stripe = await loadStripe(publishableKey, stripeAccount ? { stripeAccount } : undefined);
      if (!stripe || cancelled || !mount.current) return;
      stripeRef.current = stripe;
      const elements = stripe.elements({
        clientSecret,
        locale: locale === 'en' ? 'en' : 'fr',
        appearance: {
          theme: document.documentElement.classList.contains('dark') ? 'night' : 'stripe',
          variables: { colorPrimary: cssVar('--c-primary', '#905c5d'), colorBackground: cssVar('--c-canvas', '#ffffff'), colorText: cssVar('--c-ink', '#2b1e1f'), borderRadius: '14px', fontFamily: 'Jost Variable, system-ui, sans-serif' },
        },
      });
      elementsRef.current = elements;
      element = elements.create('payment', { defaultValues: email ? { billingDetails: { email } } : undefined });
      element.on('ready', () => setReady(true));
      element.mount(mount.current);
    })().catch(() => setError(t('Le module de paiement n’a pas pu se charger.', 'The payment form could not be loaded.')));
    return () => {
      cancelled = true;
      element?.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientSecret, publishableKey, stripeAccount]);

  const pay = async () => {
    const stripe = stripeRef.current;
    const elements = elementsRef.current;
    if (!stripe || !elements) return;
    setPaying(true);
    setError(null);
    const { error: err } = await stripe.confirmPayment({ elements, confirmParams: { return_url: returnUrl }, redirect: 'if_required' });
    if (err) {
      setError(err.message ?? t('Le paiement a échoué.', 'The payment failed.'));
      setPaying(false);
      return;
    }
    onPaid();
  };

  return (
    <div className="space-y-4">
      {!ready && !error && (
        <div className="flex justify-center py-10">
          <Spinner />
        </div>
      )}
      <div ref={mount} className={ready ? '' : 'h-0 overflow-hidden'} />
      {error && <p className="rounded-2xl border border-bad/30 bg-bad/10 px-4 py-3 text-sm text-bad">{error}</p>}
      {ready && (
        <Button onClick={pay} loading={paying} className="w-full !py-3.5 !text-base" icon={Lock}>
          {t(`Payer ${amountLabel}`, `Pay ${amountLabel}`)}
        </Button>
      )}
    </div>
  );
}
