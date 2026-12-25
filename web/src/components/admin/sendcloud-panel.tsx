'use client';

import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Check, Clock, Loader2, Printer, RefreshCw, Truck } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input } from '@/components/ui/form';
import { useToast } from '@/components/ui/toast';

interface Option {
  code: string;
  name: string;
  carrierCode: string;
  carrierName: string;
  contractId: number;
  priceCents: number | null;
  currency: string;
  leadTimeHours: number | null;
}

/** Étiquette automatique via Sendcloud : choix du transporteur au meilleur prix, achat et suivi en un clic */
export function SendcloudPanel({ orderId, onDone, onClose }: { orderId: string; onDone: () => void; onClose: () => void }) {
  const { t, money } = useI18n();
  const toast = useToast();
  const [weightInput, setWeightInput] = useState('');
  const [weight, setWeight] = useState<number | null>(null);
  const [choice, setChoice] = useState<string | null>(null);
  const [notify, setNotify] = useState(true);

  const q = useQuery({
    queryKey: ['admin', 'sendcloud', 'options', orderId, weight],
    queryFn: () => api.get<{ weightGrams: number; options: Option[] }>(`/admin/sendcloud/orders/${orderId}/options`, weight ? { weightGrams: weight } : undefined),
    retry: false,
    staleTime: 60_000,
  });
  const options = q.data?.options ?? [];
  const selected = options.find((o) => o.code === choice) ?? options[0];

  const m = useMutation({
    mutationFn: () => api.post(`/admin/sendcloud/orders/${orderId}/label`, { shippingOptionCode: selected!.code, contractId: selected!.contractId, weightGrams: q.data!.weightGrams, notifyCustomer: notify }),
    onSuccess: () => {
      toast.success(notify ? t('Étiquette créée, la cliente est prévenue', 'Label created, the customer has been notified') : t('Étiquette créée', 'Label created'));
      onDone();
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const applyWeight = () => {
    const g = Math.round(Number(weightInput.replace(',', '.')));
    setWeight(Number.isFinite(g) && g > 0 ? g : null);
  };
  const delay = (h: number | null) => (h == null ? '' : h <= 24 ? t('~ 24 h', '~ 24 h') : t(`~ ${Math.ceil(h / 24)} j`, `~ ${Math.ceil(h / 24)} d`));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <Field label={t('Poids du colis (g)', 'Parcel weight (g)')} hint={t('Calculé d’après les articles ; modifiez si l’emballage pèse lourd.', 'Computed from the items; adjust for heavy packaging.')} className="w-44">
          <Input inputMode="numeric" value={weightInput} placeholder={q.data ? String(q.data.weightGrams) : '…'} onChange={(e) => setWeightInput(e.target.value)} onBlur={applyWeight} onKeyDown={(e) => e.key === 'Enter' && applyWeight()} />
        </Field>
        <Button size="sm" variant="ghost" icon={RefreshCw} onClick={() => { applyWeight(); void q.refetch(); }}>{t('Actualiser les tarifs', 'Refresh prices')}</Button>
      </div>

      {q.isLoading && (
        <p className="flex items-center gap-2 text-sm text-muted"><Loader2 className="h-4 w-4 animate-spin" />{t('Recherche des meilleurs tarifs…', 'Looking for the best rates…')}</p>
      )}
      {q.isError && <p className="rounded-2xl bg-bad/10 p-3 text-sm text-bad">{errorMessage(q.error)}</p>}
      {q.isSuccess && options.length === 0 && (
        <p className="rounded-2xl bg-warn/12 p-3 text-sm">{t('Aucun transporteur disponible pour cette adresse et ce poids. Activez des transporteurs dans Sendcloud (Expédition → Transporteurs) ou utilisez la saisie manuelle.', 'No carrier available for this address and weight. Enable carriers in Sendcloud or use manual entry.')}</p>
      )}

      <ul className="space-y-2">
        {options.map((o, i) => {
          const on = selected?.code === o.code;
          return (
            <motion.li key={o.code} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}>
              <button type="button" onClick={() => setChoice(o.code)} className={cx('flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition', on ? 'border-primary bg-primary/8 shadow-sm' : 'border-line hover:bg-soft')}>
                <span className={cx('grid h-9 w-9 shrink-0 place-items-center rounded-full', on ? 'bg-primary text-on-primary' : 'bg-soft text-primary')}>{on ? <Check className="h-4 w-4" /> : <Truck className="h-4 w-4" />}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{o.name}</span>
                  <span className="flex items-center gap-2 text-xs text-muted">
                    {o.carrierName}
                    {o.leadTimeHours != null && <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" />{delay(o.leadTimeHours)}</span>}
                    {i === 0 && options.length > 1 && o.priceCents != null && <span className="rounded-full bg-ok/12 px-2 py-0.5 text-[11px] font-medium text-ok">{t('Moins cher', 'Cheapest')}</span>}
                  </span>
                </span>
                <span className="shrink-0 text-sm font-semibold">{o.priceCents != null ? money(o.priceCents, o.currency) : '—'}</span>
              </button>
            </motion.li>
          );
        })}
      </ul>

      {options.length > 0 && (
        <div className="space-y-3 border-t border-line pt-4">
          <Checkbox checked={notify} onChange={setNotify} label={t('Prévenir la cliente par e-mail et notification', 'Notify the customer by email and push')} />
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={onClose}>{t('Annuler', 'Cancel')}</Button>
            <Button icon={Printer} loading={m.isPending} disabled={!selected} onClick={() => m.mutate()}>
              {selected?.priceCents != null ? t(`Créer l’étiquette · ${money(selected.priceCents, selected.currency)}`, `Create label · ${money(selected.priceCents, selected.currency)}`) : t('Créer l’étiquette', 'Create label')}
            </Button>
          </div>
          <p className="text-xs text-muted">{t('Le montant est débité par Sendcloud. L’étiquette s’imprime depuis la fiche du colis.', 'Sendcloud charges this amount. Print the label from the parcel card.')}</p>
        </div>
      )}
    </div>
  );
}
