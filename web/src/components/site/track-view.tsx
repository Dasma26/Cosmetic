'use client';

import { useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { PackageSearch } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import type { OrderDetail } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';
import { PublicOrder } from './order-public';
import { usePageMeta } from './use-page-meta';

/** Suivi d'une commande sans compte : numéro + adresse e-mail */
export function TrackView() {
  const { t } = useI18n();
  const sp = useSearchParams();
  const [number, setNumber] = useState(sp.get('number') ?? '');
  const [email, setEmail] = useState(sp.get('email') ?? '');
  usePageMeta(t('Suivre ma commande', 'Track my order'));
  const track = useMutation({ mutationFn: () => api.get<OrderDetail>('/checkout/track', { number: number.trim(), email: email.trim() }) });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    track.mutate();
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-16">
      <div className="mb-8 text-center">
        <span className="mx-auto mb-4 grid h-16 w-16 animate-float place-items-center rounded-full bg-soft text-primary">
          <PackageSearch className="h-7 w-7" />
        </span>
        <h1 className="font-heading text-4xl font-semibold">{t('Suivre ma commande', 'Track my order')}</h1>
        <p className="mt-3 text-muted">{t('Saisissez le numéro reçu par e-mail et l’adresse utilisée pour commander.', 'Enter the number from your email and the address you used to order.')}</p>
      </div>
      <form onSubmit={submit} className="card mx-auto mb-8 grid max-w-xl gap-4 p-5 sm:p-7">
        <Field label={t('Numéro de commande', 'Order number')} required>
          <Input required value={number} onChange={(e) => setNumber(e.target.value)} placeholder="DAS-000123" autoCapitalize="characters" />
        </Field>
        <Field label={t('Adresse e-mail', 'Email address')} required>
          <Input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        {track.isError && <p className="rounded-2xl border border-bad/30 bg-bad/10 px-4 py-3 text-sm text-bad">{errorMessage(track.error)}</p>}
        <Button type="submit" loading={track.isPending}>{t('Suivre ma commande', 'Track my order')}</Button>
      </form>
      {track.data && (
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
          <PublicOrder order={track.data} />
        </motion.div>
      )}
    </div>
  );
}
