'use client';

import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Loader2 } from 'lucide-react';
import { cx } from '@/lib/format';

export type ButtonVariant = 'primary' | 'outline' | 'ghost' | 'danger';

export function btnClass(variant: ButtonVariant = 'primary', size: 'md' | 'sm' | 'icon' = 'md', extra?: string) {
  return cx('btn', `btn-${variant}`, size === 'sm' && 'btn-sm', size === 'icon' && 'btn-icon', extra);
}

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'md' | 'sm' | 'icon';
  loading?: boolean;
  icon?: LucideIcon;
  children?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, Props>(function Button({ variant = 'primary', size = 'md', loading, icon: Icon, children, className, disabled, type = 'button', ...rest }, ref) {
  return (
    <button ref={ref} type={type} disabled={disabled || loading} className={btnClass(variant, size, className)} {...rest}>
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : Icon ? <Icon className="h-4 w-4" /> : null}
      {children}
    </button>
  );
});
