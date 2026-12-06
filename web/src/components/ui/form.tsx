'use client';

import { forwardRef, useEffect, useId, useState, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { motion } from 'framer-motion';
import { Eye, EyeOff } from 'lucide-react';
import { cx, fromCents, toCents } from '@/lib/format';
import { useI18n } from '@/lib/i18n';

export function Field({ label, hint, error, required, children, className, htmlFor }: { label?: ReactNode; hint?: ReactNode; error?: ReactNode; required?: boolean; children: ReactNode; className?: string; htmlFor?: string }) {
  return (
    <div className={className}>
      {label && (
        <label className="label" htmlFor={htmlFor}>
          {label}
          {required && <span className="text-bad"> *</span>}
        </label>
      )}
      {children}
      {error ? <p className="mt-1 text-xs text-bad">{error}</p> : hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cx('input', className)} {...rest} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, rows = 4, ...rest }, ref) {
  return <textarea ref={ref} rows={rows} className={cx('input resize-y', className)} {...rest} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...rest }, ref) {
  return (
    <select ref={ref} className={cx('input appearance-none bg-no-repeat pr-9', className)} style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%23999' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")", backgroundPosition: 'right 0.75rem center' }} {...rest}>
      {children}
    </select>
  );
});

export function PasswordInput({ className, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const [show, setShow] = useState(false);
  const { t } = useI18n();
  return (
    <div className="relative">
      <input {...rest} type={show ? 'text' : 'password'} className={cx('input pr-11', className)} />
      <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink" aria-label={show ? t('Masquer', 'Hide') : t('Afficher', 'Show')} tabIndex={-1}>
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

/** Règle du backend : 8 caractères, une majuscule, une minuscule, un chiffre */
export const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;

export function PasswordStrength({ value }: { value: string }) {
  const { t } = useI18n();
  const checks = [
    { ok: value.length >= 8, label: t('8 caractères', '8 characters') },
    { ok: /[A-Z]/.test(value), label: t('1 majuscule', '1 uppercase') },
    { ok: /[a-z]/.test(value), label: t('1 minuscule', '1 lowercase') },
    { ok: /\d/.test(value), label: t('1 chiffre', '1 digit') },
  ];
  const score = checks.filter((c) => c.ok).length;
  const colors = ['bg-line', 'bg-bad', 'bg-warn', 'bg-warn', 'bg-ok'];
  return (
    <div className="mt-2">
      <div className="flex gap-1">
        {[1, 2, 3, 4].map((i) => (
          <motion.span key={i} className={cx('h-1.5 flex-1 rounded-full', i <= score ? colors[score] : 'bg-line')} layout />
        ))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
        {checks.map((c) => (
          <li key={c.label} className={c.ok ? 'text-ok' : 'text-muted'}>
            {c.ok ? '✓' : '○'} {c.label}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Switch({ checked, onChange, label, description, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; description?: ReactNode; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4">
      {(label || description) && (
        <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
          {label && <span className="block text-sm font-medium">{label}</span>}
          {description && <span className="block text-xs text-muted">{description}</span>}
        </label>
      )}
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx('relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-60', checked ? 'bg-primary' : 'bg-line')}
      >
        <motion.span className="absolute left-1 top-1 h-5 w-5 rounded-full bg-white shadow" animate={{ x: checked ? 20 : 0 }} transition={{ type: 'spring', stiffness: 500, damping: 30 }} />
      </button>
    </div>
  );
}

export function Checkbox({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; disabled?: boolean }) {
  return (
    <label className={cx('flex cursor-pointer items-start gap-2.5 text-sm', disabled && 'cursor-not-allowed opacity-70')}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--c-primary)]" />
      <span>{label}</span>
    </label>
  );
}

/** Montant saisi en euros, stocké en centimes */
export function MoneyInput({ cents, onChange, placeholder = '0,00', disabled, className }: { cents: number | null | undefined; onChange: (cents: number | null) => void; placeholder?: string; disabled?: boolean; className?: string }) {
  const [text, setText] = useState(cents == null ? '' : fromCents(cents));
  useEffect(() => {
    // Resynchronise uniquement si la valeur externe diffère de ce qui est saisi
    if ((cents == null ? null : toCents(text)) !== (cents ?? null)) setText(cents == null ? '' : fromCents(cents));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cents]);
  return (
    <div className={cx('relative', className)}>
      <input
        className="input pr-9"
        inputMode="decimal"
        value={text}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(e) => {
          const v = e.target.value.replace(/[^\d.,]/g, '');
          setText(v);
          onChange(v === '' ? null : toCents(v));
        }}
      />
      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted">€</span>
    </div>
  );
}

export function SegmentedControl<T extends string>({ options, value, onChange, className }: { options: { value: T; label: ReactNode }[]; value: T; onChange: (v: T) => void; className?: string }) {
  const id = useId();
  return (
    <div className={cx('inline-flex rounded-full border border-line bg-surface p-1', className)}>
      {options.map((o) => (
        <button key={o.value} type="button" onClick={() => onChange(o.value)} className={cx('relative rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors', value === o.value ? 'text-on-primary' : 'text-muted hover:text-ink')}>
          {value === o.value && <motion.span layoutId={`seg-${id}`} className="absolute inset-0 rounded-full bg-primary" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  );
}
