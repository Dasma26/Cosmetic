'use client';

import { COUNTRY_CODES, countryName } from '@/lib/countries';
import { useI18n } from '@/lib/i18n';
import type { Address } from '@/lib/types';
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form';

export interface AddressValues {
  label: string;
  civility: string;
  firstName: string;
  lastName: string;
  company: string;
  line1: string;
  line2: string;
  postalCode: string;
  city: string;
  region: string;
  country: string;
  phone: string;
  instructions: string;
  isDefaultShipping: boolean;
  isDefaultBilling: boolean;
}

export const emptyAddress = (defaults?: Partial<AddressValues>): AddressValues => ({
  label: '',
  civility: '',
  firstName: '',
  lastName: '',
  company: '',
  line1: '',
  line2: '',
  postalCode: '',
  city: '',
  region: '',
  country: 'FR',
  phone: '',
  instructions: '',
  isDefaultShipping: false,
  isDefaultBilling: false,
  ...defaults,
});

export const addressToValues = (a: Address): AddressValues => ({
  label: a.label ?? '',
  civility: a.civility ?? '',
  firstName: a.firstName,
  lastName: a.lastName,
  company: a.company ?? '',
  line1: a.line1,
  line2: a.line2 ?? '',
  postalCode: a.postalCode,
  city: a.city,
  region: a.region ?? '',
  country: a.country,
  phone: a.phone,
  instructions: a.instructions ?? '',
  isDefaultShipping: a.isDefaultShipping,
  isDefaultBilling: a.isDefaultBilling,
});

/** Corps attendu par l'API (les champs vides sont omis) */
export function addressPayload(v: AddressValues) {
  const opt = (s: string) => (s.trim() ? s.trim() : undefined);
  return {
    label: opt(v.label),
    civility: opt(v.civility),
    firstName: v.firstName.trim(),
    lastName: v.lastName.trim(),
    company: opt(v.company),
    line1: v.line1.trim(),
    line2: opt(v.line2),
    postalCode: v.postalCode.trim(),
    city: v.city.trim(),
    region: opt(v.region),
    country: v.country.toUpperCase(),
    phone: v.phone.trim(),
    instructions: opt(v.instructions),
    isDefaultShipping: v.isDefaultShipping,
    isDefaultBilling: v.isDefaultBilling,
  };
}

export function AddressFields({ value, onChange, withDefaults = true }: { value: AddressValues; onChange: (v: AddressValues) => void; withDefaults?: boolean }) {
  const { t, locale } = useI18n();
  const set = <K extends keyof AddressValues>(k: K, v: AddressValues[K]) => onChange({ ...value, [k]: v });
  const countries = [...COUNTRY_CODES].sort((a, b) => countryName(a, locale).localeCompare(countryName(b, locale), locale));
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label={t('Nom de l’adresse', 'Address name')} hint={t('Ex. Maison, Travail', 'e.g. Home, Work')} className="sm:col-span-2">
        <Input value={value.label} onChange={(e) => set('label', e.target.value)} maxLength={40} />
      </Field>
      <Field label={t('Civilité', 'Title')}>
        <Select value={value.civility} onChange={(e) => set('civility', e.target.value)}>
          <option value="">—</option>
          <option value="Mme">Mme</option>
          <option value="M.">M.</option>
          <option value="Mx">Mx</option>
        </Select>
      </Field>
      <div className="hidden sm:block" />
      <Field label={t('Prénom', 'First name')} required>
        <Input required value={value.firstName} onChange={(e) => set('firstName', e.target.value)} autoComplete="given-name" />
      </Field>
      <Field label={t('Nom', 'Last name')} required>
        <Input required value={value.lastName} onChange={(e) => set('lastName', e.target.value)} autoComplete="family-name" />
      </Field>
      <Field label={t('Société (facultatif)', 'Company (optional)')} className="sm:col-span-2">
        <Input value={value.company} onChange={(e) => set('company', e.target.value)} autoComplete="organization" />
      </Field>
      <Field label={t('Adresse', 'Address')} required className="sm:col-span-2">
        <Input required value={value.line1} onChange={(e) => set('line1', e.target.value)} autoComplete="address-line1" placeholder={t('N° et nom de la rue', 'Street number and name')} />
      </Field>
      <Field label={t('Complément d’adresse', 'Address line 2')} className="sm:col-span-2">
        <Input value={value.line2} onChange={(e) => set('line2', e.target.value)} autoComplete="address-line2" placeholder={t('Bâtiment, étage, digicode…', 'Building, floor, door code…')} />
      </Field>
      <Field label={t('Code postal', 'Postal code')} required>
        <Input required value={value.postalCode} onChange={(e) => set('postalCode', e.target.value)} autoComplete="postal-code" inputMode="text" />
      </Field>
      <Field label={t('Ville', 'City')} required>
        <Input required value={value.city} onChange={(e) => set('city', e.target.value)} autoComplete="address-level2" />
      </Field>
      <Field label={t('Région (facultatif)', 'Region (optional)')}>
        <Input value={value.region} onChange={(e) => set('region', e.target.value)} autoComplete="address-level1" />
      </Field>
      <Field label={t('Pays', 'Country')} required>
        <Select value={value.country} onChange={(e) => set('country', e.target.value)}>
          {countries.map((c) => (
            <option key={c} value={c}>
              {countryName(c, locale)}
            </option>
          ))}
          {!countries.includes(value.country as never) && <option value={value.country}>{countryName(value.country, locale)}</option>}
        </Select>
      </Field>
      <Field label={t('Téléphone', 'Phone')} required hint={t('Indispensable pour le transporteur.', 'Needed by the carrier.')} className="sm:col-span-2">
        <Input required type="tel" value={value.phone} onChange={(e) => set('phone', e.target.value)} autoComplete="tel" placeholder="+33 6 00 00 00 00" />
      </Field>
      <Field label={t('Instructions de livraison', 'Delivery instructions')} className="sm:col-span-2">
        <Textarea rows={2} value={value.instructions} maxLength={300} onChange={(e) => set('instructions', e.target.value)} placeholder={t('Ex. Laisser chez le gardien', 'e.g. Leave with the concierge')} />
      </Field>
      {withDefaults && (
        <div className="space-y-2.5 sm:col-span-2">
          <Checkbox checked={value.isDefaultShipping} onChange={(v) => set('isDefaultShipping', v)} label={t('Utiliser comme adresse de livraison par défaut', 'Use as my default shipping address')} />
          <Checkbox checked={value.isDefaultBilling} onChange={(v) => set('isDefaultBilling', v)} label={t('Utiliser comme adresse de facturation par défaut', 'Use as my default billing address')} />
        </div>
      )}
    </div>
  );
}
