'use client';

import { useMemo } from 'react';
import { X } from 'lucide-react';
import { useI18n } from '@/lib/i18n';
import { Select } from '@/components/ui/form';

const CODES = ['FR', 'BE', 'LU', 'CH', 'DE', 'NL', 'ES', 'PT', 'IT', 'AT', 'IE', 'GB', 'DK', 'SE', 'FI', 'NO', 'PL', 'CZ', 'GR', 'RO', 'HU', 'BG', 'HR', 'SK', 'SI', 'EE', 'LV', 'LT', 'MT', 'CY', 'MC', 'AD', 'GP', 'MQ', 'GF', 'RE', 'YT', 'PM', 'NC', 'PF', 'MA', 'DZ', 'TN', 'SN', 'CI', 'GN', 'ML', 'CM', 'GA', 'CG', 'CD', 'BF', 'NE', 'TG', 'BJ', 'MR', 'US', 'CA', 'AE', 'TR'];

/** Sélection de pays (codes ISO) avec noms traduits */
export function CountryPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const { locale, t } = useI18n();
  const names = useMemo(() => {
    const dn = new Intl.DisplayNames([locale === 'en' ? 'en' : 'fr'], { type: 'region' });
    const name = (c: string) => { try { return dn.of(c) ?? c; } catch { return c; } };
    return Object.fromEntries(Array.from(new Set([...CODES, ...value])).map((c) => [c, name(c)]));
  }, [locale, value]);
  const options = Object.keys(names).filter((c) => !value.includes(c)).sort((a, b) => names[a].localeCompare(names[b], locale));
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {value.map((c) => (
          <span key={c} className="inline-flex items-center gap-1 rounded-full bg-primary/10 py-1 pl-3 pr-1.5 text-xs font-medium text-primary">
            {names[c] ?? c}
            <button type="button" aria-label="remove" onClick={() => onChange(value.filter((x) => x !== c))} className="grid h-5 w-5 place-items-center rounded-full hover:bg-primary/20"><X className="h-3 w-3" /></button>
          </span>
        ))}
        {!value.length && <span className="text-xs text-muted">{t('Aucun pays', 'No country')}</span>}
      </div>
      <Select value="" onChange={(e) => e.target.value && onChange([...value, e.target.value])}>
        <option value="">{t('+ Ajouter un pays', '+ Add a country')}</option>
        {options.map((c) => <option key={c} value={c}>{names[c]} ({c})</option>)}
      </Select>
    </div>
  );
}
