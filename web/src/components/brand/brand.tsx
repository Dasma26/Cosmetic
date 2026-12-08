'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import { ChevronDown, Moon, Sun } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { DEFAULT_LOGO, DEFAULT_LOGO_DARK } from '@/lib/brand-assets';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';

/**
 * Logo de la boutique : image des réglages si elle existe, sinon le logo livré avec le site
 * (public/brand), sinon le nom en lettres espacées.
 */
/** `onClick` : le logo devient un bouton (ex. ouvre le menu mobile) au lieu d'un lien vers l'accueil */
export function Logo({ href = '/', className, compact, large, onClick, label }: { href?: string; className?: string; compact?: boolean; large?: boolean; onClick?: () => void; label?: string }) {
  const { site, resolved } = useTheme();
  const light = site?.branding?.logoUrl || DEFAULT_LOGO;
  const logo = resolved === 'dark' ? site?.branding?.logoDarkUrl || (site?.branding?.logoUrl ? site.branding.logoUrl : DEFAULT_LOGO_DARK) : light;
  const name = site?.shop?.name ?? 'Les Soins Dasma';
  const inner = logo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={logo} alt={name} className={cx('w-auto max-w-[9.5rem] object-contain transition-[height] duration-300 sm:max-w-none', large ? 'h-16' : compact ? 'h-9' : 'h-11')} />
  ) : (
    <span className="truncate font-heading text-[0.8rem] font-semibold uppercase tracking-[0.18em] text-primary sm:text-[0.95rem] sm:tracking-[0.22em]">{name}</span>
  );
  if (onClick)
    return (
      <button type="button" onClick={onClick} className={cx('inline-flex min-w-0 items-center gap-1.5 text-left', className)} aria-label={label ?? name} aria-haspopup="dialog">
        {inner}
        <ChevronDown aria-hidden className="h-4 w-4 shrink-0 text-primary" />
      </button>
    );
  return (
    <Link href={href} className={cx('inline-flex min-w-0 items-center gap-2', className)} aria-label={name}>
      {inner}
    </Link>
  );
}

export function ThemeToggle({ className }: { className?: string }) {
  const { resolved, toggle } = useTheme();
  const { user } = useAuth();
  const { t } = useI18n();
  const onClick = () => {
    const next = toggle();
    if (user) api.patch('/account/profile', { theme: next }).catch(() => undefined);
  };
  return (
    <button type="button" onClick={onClick} className={cx('btn btn-ghost btn-icon relative overflow-hidden', className)} aria-label={resolved === 'dark' ? t('Passer en thème clair', 'Switch to light theme') : t('Passer en thème sombre', 'Switch to dark theme')}>
      <motion.span key={resolved} initial={{ rotate: -90, scale: 0.4, opacity: 0 }} animate={{ rotate: 0, scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 300, damping: 18 }} className="block">
        {resolved === 'dark' ? <Moon className="h-5 w-5" /> : <Sun className="h-5 w-5" />}
      </motion.span>
    </button>
  );
}

export function LangSwitch({ className }: { className?: string }) {
  const { locale, setLocale } = useI18n();
  const { user } = useAuth();
  const choose = (l: string) => {
    setLocale(l);
    if (user) api.patch('/account/profile', { locale: l }).catch(() => undefined);
  };
  return (
    <div className={cx('inline-flex rounded-full border border-line p-0.5 text-xs font-semibold', className)}>
      {['fr', 'en'].map((l) => (
        <button key={l} type="button" onClick={() => choose(l)} className={cx('rounded-full px-2.5 py-1 uppercase transition-colors', locale === l ? 'bg-primary text-on-primary' : 'text-muted hover:text-ink')}>
          {l}
        </button>
      ))}
    </div>
  );
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  const letters =
    name
      .split(/[\s@.]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0])
      .join('')
      .toUpperCase() || '?';
  return <span className={cx('grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/15 text-sm font-semibold text-primary', className)}>{letters}</span>;
}
