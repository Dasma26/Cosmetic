'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { Building2, MapPin, Pencil, Plus, Receipt, Trash2, Truck } from 'lucide-react';
import { api } from '@/lib/api';
import { countryName } from '@/lib/countries';
import { useI18n } from '@/lib/i18n';
import type { Address } from '@/lib/types';
import { AddressFields, addressPayload, addressToValues, emptyAddress, type AddressValues } from '@/components/account/address-form';
import { Button } from '@/components/ui/button';
import { Badge, EmptyState, SkeletonCards } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/layout-bits';
import { Modal, useConfirm } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';

export default function AddressesPage() {
  const { t, locale } = useI18n();
  const toast = useToast();
  const confirm = useConfirm();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<{ id: string | null; values: AddressValues } | null>(null);

  const { data, isLoading } = useQuery({ queryKey: ['account', 'addresses'], queryFn: () => api.get<Address[]>('/account/addresses') });
  const refresh = () => qc.invalidateQueries({ queryKey: ['account', 'addresses'] });

  const save = useMutation({
    mutationFn: ({ id, values }: { id: string | null; values: AddressValues }) => (id ? api.put(`/account/addresses/${id}`, addressPayload(values)) : api.post('/account/addresses', addressPayload(values))),
    onSuccess: () => {
      refresh();
      setEditing(null);
      toast.success(t('Adresse enregistrée', 'Address saved'));
    },
    onError: (e) => toast.error(e),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.del(`/account/addresses/${id}`),
    onSuccess: () => {
      refresh();
      toast.success(t('Adresse supprimée', 'Address deleted'));
    },
    onError: (e) => toast.error(e),
  });
  const setDefault = useMutation({
    mutationFn: ({ id, kind }: { id: string; kind: 'shipping' | 'billing' }) => api.post(`/account/addresses/${id}/default/${kind}`),
    onSuccess: refresh,
    onError: (e) => toast.error(e),
  });

  const askRemove = async (a: Address) => {
    if (await confirm({ title: t('Supprimer cette adresse ?', 'Delete this address?'), message: `${a.line1}, ${a.postalCode} ${a.city}`, confirmLabel: t('Supprimer', 'Delete'), danger: true })) remove.mutate(a.id);
  };

  return (
    <>
      <PageHeader
        title={t('Mes adresses', 'My addresses')}
        description={t('Gagnez du temps au moment de commander.', 'Save time when you order.')}
        actions={
          <Button icon={Plus} onClick={() => setEditing({ id: null, values: emptyAddress({ isDefaultShipping: !data?.length, isDefaultBilling: !data?.length }) })}>
            {t('Ajouter une adresse', 'Add an address')}
          </Button>
        }
      />

      {isLoading ? (
        <SkeletonCards count={2} />
      ) : !data?.length ? (
        <div className="card">
          <EmptyState icon={MapPin} title={t('Aucune adresse enregistrée', 'No saved address')} text={t('Ajoutez votre première adresse pour commander plus vite.', 'Add your first address to check out faster.')} action={<Button icon={Plus} onClick={() => setEditing({ id: null, values: emptyAddress({ isDefaultShipping: true, isDefaultBilling: true }) })}>{t('Ajouter une adresse', 'Add an address')}</Button>} />
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <AnimatePresence>
            {data.map((a, i) => (
              <motion.article key={a.id} layout initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }} transition={{ delay: i * 0.05 }} className="card card-hover flex flex-col p-5">
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <h3 className="mr-auto text-base font-semibold">{a.label || t('Adresse', 'Address')}</h3>
                  {a.isDefaultShipping && (
                    <Badge tone="primary">
                      <Truck className="h-3 w-3" />
                      {t('Livraison', 'Shipping')}
                    </Badge>
                  )}
                  {a.isDefaultBilling && (
                    <Badge tone="info">
                      <Receipt className="h-3 w-3" />
                      {t('Facturation', 'Billing')}
                    </Badge>
                  )}
                </div>
                <address className="flex-1 text-sm not-italic leading-relaxed text-ink/90">
                  <span className="font-medium">
                    {a.civility} {a.firstName} {a.lastName}
                  </span>
                  {a.company && (
                    <span className="flex items-center gap-1 text-muted">
                      <Building2 className="h-3.5 w-3.5" />
                      {a.company}
                    </span>
                  )}
                  <br />
                  {a.line1}
                  {a.line2 && (
                    <>
                      <br />
                      {a.line2}
                    </>
                  )}
                  <br />
                  {a.postalCode} {a.city}
                  {a.region ? `, ${a.region}` : ''}
                  <br />
                  {countryName(a.country, locale)}
                  <br />
                  <span className="text-muted">{a.phone}</span>
                  {a.instructions && <span className="mt-2 block rounded-xl bg-soft px-3 py-2 text-xs text-muted">{a.instructions}</span>}
                </address>
                <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
                  <Button size="sm" variant="outline" icon={Pencil} onClick={() => setEditing({ id: a.id, values: addressToValues(a) })}>
                    {t('Modifier', 'Edit')}
                  </Button>
                  {!a.isDefaultShipping && (
                    <Button size="sm" variant="ghost" onClick={() => setDefault.mutate({ id: a.id, kind: 'shipping' })}>
                      {t('Par défaut (livraison)', 'Default (shipping)')}
                    </Button>
                  )}
                  {!a.isDefaultBilling && (
                    <Button size="sm" variant="ghost" onClick={() => setDefault.mutate({ id: a.id, kind: 'billing' })}>
                      {t('Par défaut (facturation)', 'Default (billing)')}
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" className="ml-auto text-bad" icon={Trash2} onClick={() => askRemove(a)} aria-label={t('Supprimer', 'Delete')} />
                </div>
              </motion.article>
            ))}
          </AnimatePresence>
        </div>
      )}

      <Modal
        open={!!editing}
        onClose={() => setEditing(null)}
        size="lg"
        title={editing?.id ? t("Modifier l'adresse", 'Edit address') : t('Nouvelle adresse', 'New address')}
        footer={
          <>
            <Button variant="outline" onClick={() => setEditing(null)}>
              {t('Annuler', 'Cancel')}
            </Button>
            <Button loading={save.isPending} form="address-form" type="submit">
              {t('Enregistrer', 'Save')}
            </Button>
          </>
        }
      >
        {editing && (
          <form
            id="address-form"
            onSubmit={(e) => {
              e.preventDefault();
              save.mutate(editing);
            }}
          >
            <AddressFields value={editing.values} onChange={(values) => setEditing({ ...editing, values })} />
          </form>
        )}
      </Modal>
    </>
  );
}
