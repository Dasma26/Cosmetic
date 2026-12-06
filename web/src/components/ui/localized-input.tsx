'use client';

import { useState } from 'react';
import { Copy } from 'lucide-react';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useSite } from '@/lib/theme';
import type { Localized } from '@/lib/types';
import { Input, Textarea } from './form';

/** Langues de contenu de la boutique (réglage « Langues » de l'admin) */
export function useContentLocales(): { locales: string[]; defaultLocale: string } {
  const site = useSite();
  return { locales: site?.tenant.locales?.length ? site.tenant.locales : ['fr', 'en'], defaultLocale: site?.tenant.defaultLocale ?? 'fr' };
}

interface Props {
  label?: string;
  value: Localized | null | undefined;
  onChange: (value: Localized) => void;
  multiline?: boolean;
  rows?: number;
  placeholder?: string;
  required?: boolean;
  className?: string;
  maxLength?: number;
}

/** Champ multilingue : un onglet par langue, pastille orange quand une traduction manque */
export function LocalizedInput({ label, value, onChange, multiline, rows = 4, placeholder, required, className, maxLength }: Props) {
  const { t } = useI18n();
  const { locales, defaultLocale } = useContentLocales();
  const [active, setActive] = useState(defaultLocale);
  const current = locales.includes(active) ? active : locales[0];
  const val = value ?? {};
  const set = (loc: string, v: string) => onChange({ ...val, [loc]: v });
  const filled = (loc: string) => !!val[loc]?.trim();
  const anyFilled = locales.some(filled);
  const showCopy = current !== defaultLocale && !filled(current) && filled(defaultLocale);

  return (
    <div className={className}>
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        {label && (
          <span className="label !mb-0">
            {label}
            {required && <span className="text-bad"> *</span>}
          </span>
        )}
        <div className="flex gap-1">
          {locales.map((loc) => (
            <span
              key={loc}
              role="tab"
              tabIndex={0}
              aria-selected={current === loc}
              onClick={() => setActive(loc)}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setActive(loc)}
              className={cx('relative cursor-pointer select-none rounded-full px-2.5 py-1 text-xs font-semibold uppercase transition-colors', current === loc ? 'bg-primary text-on-primary' : 'bg-soft text-muted hover:text-ink')}
            >
              {loc}
              {anyFilled && !filled(loc) && <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-warn ring-2 ring-canvas" title={t('Traduction manquante', 'Missing translation')} />}
            </span>
          ))}
        </div>
      </div>
      {multiline ? (
        <Textarea rows={rows} value={val[current] ?? ''} onChange={(e) => set(current, e.target.value)} placeholder={placeholder} maxLength={maxLength} />
      ) : (
        <Input value={val[current] ?? ''} onChange={(e) => set(current, e.target.value)} placeholder={placeholder} maxLength={maxLength} />
      )}
      {showCopy && (
        <button type="button" onClick={() => set(current, val[defaultLocale])} className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-primary hover:underline">
          <Copy className="h-3 w-3" />
          {t(`Copier depuis ${defaultLocale.toUpperCase()}`, `Copy from ${defaultLocale.toUpperCase()}`)}
        </button>
      )}
    </div>
  );
}
