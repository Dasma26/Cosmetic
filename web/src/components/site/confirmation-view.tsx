'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { CheckCircle2, Clock3, Mail, UserPlus } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useCart } from '@/lib/cart';
import { useI18n } from '@/lib/i18n';
import type { OrderDetail } from '@/lib/types';
import { ErrorState, PageLoader } from '@/components/ui/feedback';
import { LAST_ORDER_KEY } from './checkout-view';
import { PublicOrder } from './order-public';
import { usePageMeta } from './use-page-meta';

export function ConfirmationView() {
  const { t } = useI18n();
  const sp = useSearchParams();
  const { status } = useAuth();
  const cart = useCart();
  const orderId = sp.get('order');
  const redirectStatus = sp.get('redirect_status');
  usePageMeta(t('Commande confirmée', 'Order confirmed'));

  const stored = useMemo(() => {
    try {
      return JSON.parse(sessionStorage.getItem(LAST_ORDER_KEY) ?? 'null') as { id: string; number: string; email: string } | null;
    } catch {
      return null;
    }
  }, []);

  const isAuth = status === 'authenticated';
  const { data, isError, refetch } = useQuery({
    queryKey: ['confirmation', orderId, isAuth],
    queryFn: () => (isAuth ? api.get<OrderDetail>(`/account/orders/${orderId}`) : api.get<OrderDetail>('/checkout/track', { number: stored!.number, email: stored!.email })),
    enabled: status !== 'loading' && !!orderId && (isAuth || !!stored),
    // Le paiement est confirmé par Stripe de façon asynchrone : on interroge quelques secondes
    refetchInterval: (q) => (q.state.data && q.state.data.status !== 'PENDING_PAYMENT' ? false : 3000),
    retry: false,
  });

  useEffect(() => {
    if (data && data.status !== 'PENDING_PAYMENT') cart.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.status]);

  if (status === 'loading') return <PageLoader />;
  if (!orderId || (!isAuth && !stored) || isError)
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <ErrorState message={t('Impossible de retrouver cette commande ici. Consultez votre e-mail de confirmation ou le suivi de commande.', 'We could not retrieve this order here. Check your confirmation email or the order tracking page.')} onRetry={() => refetch()} />
        <p className="mt-6 text-center">
          <Link href="/suivi" className="btn btn-outline">{t('Suivre ma commande', 'Track my order')}</Link>
        </p>
      </div>
    );
  if (!data) return <PageLoader />;

  const pending = data.status === 'PENDING_PAYMENT';
  const failed = redirectStatus === 'failed';

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
      <motion.div initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} className="mb-10 text-center">
        <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 14, delay: 0.1 }} className={`mx-auto mb-5 grid h-20 w-20 place-items-center rounded-full ${pending ? 'bg-warn/15 text-warn' : 'bg-ok/15 text-ok'}`}>
          {pending ? <Clock3 className="h-10 w-10" /> : <CheckCircle2 className="h-10 w-10" />}
        </motion.div>
        <h1 className="font-heading text-4xl font-semibold">{pending ? (failed ? t('Paiement non abouti', 'Payment not completed') : t('Validation du paiement…', 'Confirming your payment…')) : t('Merci pour votre commande !', 'Thank you for your order!')}</h1>
        <p className="mx-auto mt-3 max-w-lg text-muted">
          {pending
            ? failed
              ? t('Le paiement n’a pas abouti. Vous pouvez réessayer depuis votre panier.', 'The payment did not go through. You can try again from your cart.')
              : t('Nous attendons la confirmation de votre banque, cela ne prend que quelques secondes.', 'We are waiting for your bank’s confirmation. This only takes a few seconds.')
            : t(`Votre commande ${data.number} est confirmée. Un e-mail de confirmation vous a été envoyé.`, `Your order ${data.number} is confirmed. A confirmation email is on its way.`)}
        </p>
        {!pending && (
          <p className="mx-auto mt-3 inline-flex items-center gap-2 rounded-full bg-soft px-4 py-2 text-sm">
            <Mail className="h-4 w-4 text-primary" />
            {data.email}
          </p>
        )}
      </motion.div>

      <PublicOrder order={data} />

      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link href="/boutique" className="btn btn-primary">{t('Continuer mes achats', 'Continue shopping')}</Link>
        {isAuth ? (
          <Link href={`/compte/commandes/${data.id}`} className="btn btn-outline">{t('Voir dans mon compte', 'View in my account')}</Link>
        ) : (
          <Link href={`/inscription?next=${encodeURIComponent('/compte')}`} className="btn btn-outline">
            <UserPlus className="h-4 w-4" />
            {t('Créer mon compte pour suivre mes commandes', 'Create an account to follow your orders')}
          </Link>
        )}
      </div>
    </div>
  );
}
