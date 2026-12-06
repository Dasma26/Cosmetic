'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { motion } from 'framer-motion';
import type { LucideIcon } from 'lucide-react';
import { cx } from '@/lib/format';
import type { Permission } from '@/lib/types';

export interface NavItem {
  href: string;
  label: string;
  /** Libellé court pour la barre mobile */
  short?: string;
  icon: LucideIcon;
  /** Actif uniquement sur l'adresse exacte (page d'accueil de l'espace) */
  exact?: boolean;
  badge?: number;
  perm?: Permission;
  /** Réservé aux rôles ADMIN et SUPER_ADMIN */
  adminOnly?: boolean;
  superOnly?: boolean;
}

export interface NavGroup {
  title?: string;
  items: NavItem[];
}

export function isActive(pathname: string, item: Pick<NavItem, 'href' | 'exact'>): boolean {
  if (item.exact) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export function NavLinks({ groups, onNavigate, id }: { groups: NavGroup[]; onNavigate?: () => void; id: string }) {
  const pathname = usePathname();
  return (
    <nav className="space-y-5">
      {groups.map((g, gi) => (
        <div key={g.title ?? gi}>
          {g.title && <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted/80">{g.title}</p>}
          <ul className="space-y-0.5">
            {g.items.map((item) => {
              const active = isActive(pathname, item);
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link href={item.href} onClick={onNavigate} className={cx('relative flex items-center gap-3 rounded-2xl px-3 py-2.5 text-[0.92rem] font-medium transition-colors', active ? 'text-primary' : 'text-ink/80 hover:bg-soft/70 hover:text-ink')}>
                    {active && <motion.span layoutId={`nav-pill-${id}`} className="absolute inset-0 rounded-2xl bg-primary/12" transition={{ type: 'spring', stiffness: 420, damping: 36 }} />}
                    <Icon className="relative h-[18px] w-[18px] shrink-0" />
                    <span className="relative flex-1 truncate">{item.label}</span>
                    {!!item.badge && item.badge > 0 && <span className="relative rounded-full bg-primary px-1.5 py-0.5 text-[11px] font-bold leading-none text-on-primary">{item.badge > 99 ? '99+' : item.badge}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
