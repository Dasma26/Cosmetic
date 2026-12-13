'use client';

import { useI18n } from '@/lib/i18n';
import { CHANNELS, COUNTRIES, type ResellerProfile } from '@/lib/reseller';
import { Field, Input, Select, Textarea } from '@/components/ui/form';

export const emptyReseller = { firstName: '', lastName: '', email: '', phone: '', companyName: '', siret: '', vatNumber: '', line1: '', postalCode: '', city: '', country: 'FR', salesChannel: 'SALON', volumeEstimate: '', adminNotes: '' };
export type ResellerForm = typeof emptyReseller;

export const toForm = (p: ResellerProfile): ResellerForm => ({
  firstName: p.firstName,
  lastName: p.lastName,
  email: p.email,
  phone: p.phone,
  companyName: p.companyName,
  siret: p.siret ?? '',
  vatNumber: p.vatNumber ?? '',
  line1: p.line1 ?? '',
  postalCode: p.postalCode ?? '',
  city: p.city,
  country: p.country,
  salesChannel: p.salesChannel,
  volumeEstimate: p.volumeEstimate ?? '',
  adminNotes: p.adminNotes ?? '',
});

/** Champs communs à la création et à la fiche (l'adresse e-mail ne change plus après la création) */
export function ResellerFields({ value, onChange, lockEmail }: { value: ResellerForm; onChange: (v: ResellerForm) => void; lockEmail?: boolean }) {
  const { t } = useI18n();
  const bind = (k: keyof ResellerForm) => ({ value: value[k], onChange: (e: { target: { value: string } }) => onChange({ ...value, [k]: e.target.value }) });
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label={t('Prénom', 'First name')} required><Input {...bind('firstName')} /></Field>
      <Field label={t('Nom', 'Last name')} required><Input {...bind('lastName')} /></Field>
      <Field label="E-mail" required><Input type="email" {...bind('email')} readOnly={lockEmail} /></Field>
      <Field label={t('Téléphone', 'Phone')} required><Input type="tel" {...bind('phone')} /></Field>
      <Field label={t('Entreprise', 'Company')} required className="sm:col-span-2"><Input {...bind('companyName')} /></Field>
      <Field label={t('Pays', 'Country')}><Select {...bind('country')}>{COUNTRIES.map(([code, fr, en]) => <option key={code} value={code}>{t(fr, en)}</option>)}</Select></Field>
      <Field label={value.country === 'FR' ? 'SIRET' : t('N° d’immatriculation', 'Registration number')}><Input {...bind('siret')} /></Field>
      <Field label={t('N° de TVA', 'VAT number')}><Input {...bind('vatNumber')} /></Field>
      <Field label={t('Canal de vente', 'Sales channel')}><Select {...bind('salesChannel')}>{Object.entries(CHANNELS).map(([k, l]) => <option key={k} value={k}>{t(l.fr, l.en)}</option>)}</Select></Field>
      <Field label={t('Adresse', 'Address')} className="sm:col-span-2"><Input {...bind('line1')} /></Field>
      <Field label={t('Code postal', 'Postcode')}><Input {...bind('postalCode')} /></Field>
      <Field label={t('Ville', 'City')} required><Input {...bind('city')} /></Field>
      <Field label={t('Notes internes (invisibles pour le revendeur)', 'Internal notes (hidden from the reseller)')} className="sm:col-span-2"><Textarea rows={3} {...bind('adminNotes')} /></Field>
    </div>
  );
}
