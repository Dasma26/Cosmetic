'use client';

import { useEffect, useId, useState, type ReactNode, type SelectHTMLAttributes } from 'react';
import Link from 'next/link';
import { animate, motion } from 'framer-motion';
import { ArrowLeft, ChevronLeft, ChevronRight, Search, TrendingDown, TrendingUp, type LucideIcon } from 'lucide-react';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { Button } from './button';
import { Select } from './form';

export function PageHeader({ title, description, actions, back, eyebrow }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; back?: { href: string; label?: string }; eyebrow?: ReactNode }) {
  const { t } = useI18n();
  return (
    <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="mb-4 sm:mb-6">
      {back && (
        <Link href={back.href} className="mb-2 inline-flex items-center gap-1.5 text-sm text-muted hover:text-primary">
          <ArrowLeft className="h-4 w-4" />
          {back.label ?? t('Retour', 'Back')}
        </Link>
      )}
      {eyebrow && <div className="mb-1 text-xs font-medium uppercase tracking-[0.14em] text-primary">{eyebrow}</div>}
      {/* Titre et actions sur la même ligne (les actions passent dessous seulement si la place manque) */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h1 className="min-w-0 text-2xl font-semibold sm:text-3xl">{title}</h1>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {description && <p className="mt-1 max-w-2xl text-sm text-muted">{description}</p>}
    </motion.div>
  );
}

export function Section({ title, description, actions, children, className, padded = true }: { title?: ReactNode; description?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; padded?: boolean }) {
  return (
    <section className={cx('card', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            {title && <h2 className="text-lg font-semibold">{title}</h2>}
            {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
          </div>
          {actions}
        </header>
      )}
      <div className={padded ? 'p-5' : undefined}>{children}</div>
    </section>
  );
}

export function SearchInput({ value, onChange, placeholder, className, compact }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string; compact?: boolean }) {
  const { t } = useI18n();
  return (
    <div className={cx('relative', className)}>
      <Search className={cx('pointer-events-none absolute top-1/2 -translate-y-1/2 text-muted', compact ? 'left-3 h-4 w-4' : 'left-3.5 h-4 w-4')} />
      <input className={cx('input', compact ? 'min-w-0 !py-2 !pl-9 !pr-2 !text-sm' : 'pl-10')} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder ?? t('Rechercher…', 'Search…')} type="search" />
    </div>
  );
}

/**
 * Barre de recherche + filtres sur UNE seule ligne (même sur mobile) :
 * la recherche prend la place restante, les listes déroulantes restent compactes.
 * `actions` se place à droite (ex. boutons d'export).
 */
export function FilterBar({ search, onSearch, placeholder, children, actions, className }: { search: string; onSearch: (v: string) => void; placeholder?: string; children?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <div className={cx('my-3 flex items-center gap-2 sm:my-4 sm:gap-3', className)}>
      <SearchInput compact className="min-w-0 flex-1 sm:max-w-sm" value={search} onChange={onSearch} placeholder={placeholder} />
      {children}
      {actions && <div className="ml-auto flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Liste déroulante compacte pour FilterBar : largeur limitée sur mobile, texte tronqué. */
export function FilterSelect({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <Select className={cx('!w-auto shrink-0 truncate !py-2 !pl-2.5 !pr-7 !text-[13px] sm:!pl-3 sm:!pr-9 sm:!text-sm', className ?? 'max-w-[7.5rem] sm:max-w-none')} {...rest}>
      {children}
    </Select>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange, className }: { tabs: { key: T; label: ReactNode; count?: number; icon?: LucideIcon }[]; value: T; onChange: (key: T) => void; className?: string }) {
  const id = useId();
  return (
    <div className={cx('-mx-4 overflow-x-auto px-4 scrollbar-none sm:mx-0 sm:px-0', className)}>
      <div className="flex min-w-max gap-1 border-b border-line">
        {tabs.map((tab) => {
          const active = tab.key === value;
          const Icon = tab.icon;
          return (
            <button key={tab.key} type="button" onClick={() => onChange(tab.key)} className={cx('relative flex items-center gap-2 whitespace-nowrap px-4 py-3 text-sm font-medium transition-colors', active ? 'text-primary' : 'text-muted hover:text-ink')}>
              {Icon && <Icon className="h-4 w-4" />}
              {tab.label}
              {tab.count !== undefined && <span className={cx('rounded-full px-1.5 py-0.5 text-[11px] leading-none', active ? 'bg-primary text-on-primary' : 'bg-soft text-muted')}>{tab.count}</span>}
              {active && <motion.span layoutId={`tab-${id}`} className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-primary" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function Pagination({ page, pageCount, total, onPage }: { page: number; pageCount: number; total?: number; onPage: (p: number) => void }) {
  const { t } = useI18n();
  if (pageCount <= 1) return total !== undefined ? <p className="pt-3 text-center text-xs text-muted">{total} {t('résultat(s)', 'result(s)')}</p> : null;
  return (
    <div className="flex items-center justify-between gap-3 pt-4">
      <p className="hidden text-xs text-muted sm:block">{total !== undefined && `${total} ${t('résultats', 'results')}`}</p>
      <div className="mx-auto flex items-center gap-2 sm:mx-0">
        <Button variant="outline" size="sm" icon={ChevronLeft} disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label={t('Page précédente', 'Previous page')} />
        <span className="min-w-20 text-center text-sm">
          {page} / {pageCount}
        </span>
        <Button variant="outline" size="sm" icon={ChevronRight} disabled={page >= pageCount} onClick={() => onPage(page + 1)} aria-label={t('Page suivante', 'Next page')} />
      </div>
    </div>
  );
}

/** Nombre qui s'anime jusqu'à sa valeur */
export function AnimatedNumber({ value, format }: { value: number; format?: (n: number) => string }) {
  const [display, setDisplay] = useState(0);
  useEffect(() => {
    const controls = animate(0, value, { duration: 0.9, ease: 'easeOut', onUpdate: (v) => setDisplay(v) });
    return () => controls.stop();
  }, [value]);
  return <>{format ? format(Math.round(display)) : Math.round(display).toLocaleString()}</>;
}

export function StatCard({ label, value, format, change, icon: Icon, hint, tone = 'primary', href, delay = 0 }: { label: ReactNode; value: number; format?: (n: number) => string; change?: number | null; icon?: LucideIcon; hint?: ReactNode; tone?: 'primary' | 'ok' | 'warn' | 'bad'; href?: string; delay?: number }) {
  const toneBg = { primary: 'bg-primary/12 text-primary', ok: 'bg-ok/12 text-ok', warn: 'bg-warn/14 text-warn', bad: 'bg-bad/12 text-bad' }[tone];
  const inner = (
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay, type: 'spring', stiffness: 260, damping: 26 }} className={cx('card relative h-full overflow-hidden p-3 sm:p-5', href && 'card-hover')}>
      <div className="flex items-start justify-between gap-2 sm:gap-3">
        <p className="text-xs leading-snug text-muted sm:text-sm">{label}</p>
        {Icon && (
          <span className={cx('grid h-8 w-8 shrink-0 place-items-center rounded-xl sm:h-10 sm:w-10 sm:rounded-2xl', toneBg)}>
            <Icon className="h-4 w-4 sm:h-5 sm:w-5" />
          </span>
        )}
      </div>
      <p className="mt-1 text-xl font-semibold tracking-tight sm:mt-3 sm:text-3xl">
        <AnimatedNumber value={value} format={format} />
      </p>
      <div className="mt-0.5 flex items-center gap-2 text-[11px] leading-snug sm:mt-1 sm:min-h-5 sm:text-xs">
        {change != null && (
          <span className={cx('inline-flex items-center gap-1 font-medium', change >= 0 ? 'text-ok' : 'text-bad')}>
            {change >= 0 ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
            {change > 0 ? '+' : ''}
            {change}%
          </span>
        )}
        {hint && <span className="text-muted">{hint}</span>}
      </div>
    </motion.div>
  );
  return href ? <Link href={href}>{inner}</Link> : inner;
}
