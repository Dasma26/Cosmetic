'use client';

import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, Loader2, type LucideIcon } from 'lucide-react';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { Button } from './button';

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cx('h-5 w-5 animate-spin text-primary', className)} />;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('skeleton', className)} />;
}

export function PageLoader() {
  return (
    <div className="grid min-h-[40vh] place-items-center">
      <Spinner className="h-8 w-8" />
    </div>
  );
}

export function SkeletonCards({ count = 3, className }: { count?: number; className?: string }) {
  return (
    <div className={cx('grid gap-4 sm:grid-cols-2 xl:grid-cols-3', className)}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="card space-y-3 p-5">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-3 w-full" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, text, action, className }: { icon?: LucideIcon; title: ReactNode; text?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className={cx('flex flex-col items-center justify-center px-6 py-14 text-center', className)}>
      {Icon && (
        <div className="mb-4 grid h-16 w-16 animate-float place-items-center rounded-full bg-soft text-primary">
          <Icon className="h-7 w-7" />
        </div>
      )}
      <h3 className="text-lg font-semibold">{title}</h3>
      {text && <p className="mt-1.5 max-w-sm text-sm text-muted">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </motion.div>
  );
}

export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  const { t } = useI18n();
  return (
    <div className="card flex flex-col items-center gap-3 p-8 text-center">
      <AlertTriangle className="h-8 w-8 text-bad" />
      <p className="text-sm">{message ?? t('Impossible de charger les données.', 'Unable to load the data.')}</p>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          {t('Réessayer', 'Try again')}
        </Button>
      )}
    </div>
  );
}

export type Tone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'info';

const TONES: Record<Tone, string> = {
  neutral: 'bg-soft text-muted border-line',
  primary: 'bg-primary/12 text-primary border-primary/25',
  success: 'bg-ok/12 text-ok border-ok/25',
  warning: 'bg-warn/14 text-warn border-warn/30',
  danger: 'bg-bad/12 text-bad border-bad/25',
  info: 'bg-primary/8 text-ink border-line',
};

/** Version pleine, lisible posée sur une photo (cartes produits) : fond opaque, texte contrasté, légère ombre */
const SOLID: Record<Tone, string> = {
  neutral: 'bg-ink/85 text-canvas border-transparent',
  primary: 'bg-primary text-on-primary border-transparent',
  success: 'bg-ok text-white border-transparent',
  warning: 'bg-warn text-white border-transparent',
  danger: 'bg-bad text-white border-transparent',
  info: 'bg-canvas text-ink border-line',
};

export function Badge({ tone = 'neutral', children, className, dot, solid }: { tone?: Tone; children: ReactNode; className?: string; dot?: boolean; solid?: boolean }) {
  return (
    <span className={cx('chip', solid ? cx(SOLID[tone], 'font-semibold shadow-md shadow-black/15') : TONES[tone], className)}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}
