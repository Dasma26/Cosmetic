'use client';

import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { cx } from '@/lib/format';
import { Skeleton } from './feedback';

export interface Column<T> {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** Colonne mise en avant : sert de titre sur la carte mobile */
  primary?: boolean;
  /** Masquée sur la carte mobile */
  hideOnMobile?: boolean;
  /** Carte mobile : placée en haut à droite (badge de statut, newsletter…) */
  corner?: boolean;
  /** Carte mobile : mise en valeur à droite de la ligne d'infos (montant, total…) */
  highlight?: boolean;
  /** Carte mobile : n'affiche pas le libellé de colonne devant la valeur */
  noLabel?: boolean;
  align?: 'left' | 'right' | 'center';
  className?: string;
}

interface Props<T> {
  columns: Column<T>[];
  rows: T[] | undefined;
  rowKey: (row: T) => string;
  loading?: boolean;
  onRowClick?: (row: T) => void;
  empty?: ReactNode;
  /** Rendu personnalisé de la carte mobile */
  mobileCard?: (row: T) => ReactNode;
  selected?: Set<string>;
}

const ALIGN = { left: 'text-left', right: 'text-right', center: 'text-center' };

/** Tableau sur ordinateur, liste de cartes animées sur mobile */
export function DataTable<T>({ columns, rows, rowKey, loading, onRowClick, empty, mobileCard, selected }: Props<T>) {
  if (loading && !rows) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-14" />
        ))}
      </div>
    );
  }
  if (!rows?.length) return <>{empty}</>;

  const primary = columns.find((c) => c.primary) ?? columns[0];
  const corner = columns.filter((c) => c !== primary && !c.hideOnMobile && c.corner);
  const highlight = columns.find((c) => c !== primary && !c.hideOnMobile && !c.corner && c.highlight);
  const secondary = columns.filter((c) => c !== primary && c !== highlight && !c.hideOnMobile && !c.corner);

  return (
    <>
      {/* Ordinateur */}
      <div className="card hidden overflow-hidden md:block">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line bg-surface text-left text-xs uppercase tracking-wide text-muted">
                {columns.map((c) => (
                  <th key={c.key} className={cx('whitespace-nowrap px-4 py-3 font-medium', ALIGN[c.align ?? 'left'], c.className)}>
                    {c.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <motion.tr
                  key={rowKey(row)}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(i, 12) * 0.02 }}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={cx('border-b border-line/70 last:border-0 transition-colors', onRowClick && 'cursor-pointer hover:bg-soft/60', selected?.has(rowKey(row)) && 'bg-primary/6')}
                >
                  {columns.map((c) => (
                    <td key={c.key} className={cx('px-4 py-3 align-middle', ALIGN[c.align ?? 'left'], c.className)}>
                      {c.cell(row)}
                    </td>
                  ))}
                </motion.tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile : cartes compactes — titre + badge en haut, infos en ligne, montant à droite */}
      <div className="space-y-2 md:hidden">
        {rows.map((row, i) => (
          <motion.div
            key={rowKey(row)}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: Math.min(i, 8) * 0.03 }}
            onClick={onRowClick ? () => onRowClick(row) : undefined}
            className={cx('card px-3 py-2.5', onRowClick && 'card-hover cursor-pointer active:scale-[0.99]', selected?.has(rowKey(row)) && 'border-primary')}
          >
            {mobileCard ? (
              mobileCard(row)
            ) : (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 text-sm font-medium">{primary.cell(row)}</div>
                  {corner.length > 0 && (
                    <div className="flex shrink-0 items-center gap-1.5">
                      {corner.map((c) => (
                        <span key={c.key}>{c.cell(row)}</span>
                      ))}
                    </div>
                  )}
                </div>
                {(secondary.length > 0 || highlight) && (
                  <div className="mt-1.5 flex items-end justify-between gap-3 border-t border-line/60 pt-1.5">
                    <dl className="flex min-w-0 flex-1 flex-wrap gap-x-3 gap-y-0.5 text-[13px] leading-5">
                      {secondary.map((c) => (
                        <div key={c.key} className="flex min-w-0 items-center gap-1">
                          {c.header && !c.noLabel ? <dt className="shrink-0 text-xs text-muted">{c.header}</dt> : null}
                          <dd className="min-w-0 truncate">{c.cell(row)}</dd>
                        </div>
                      ))}
                    </dl>
                    {highlight && <div className="shrink-0 text-sm font-semibold text-primary">{highlight.cell(row)}</div>}
                  </div>
                )}
              </>
            )}
          </motion.div>
        ))}
      </div>
    </>
  );
}
