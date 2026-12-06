'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, CheckCheck } from 'lucide-react';
import { api } from '@/lib/api';
import { relativeTime } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import type { Notification, Paged } from '@/lib/types';
import { cx } from '@/lib/format';

interface Props {
  /** Page « toutes les notifications » */
  allHref: string;
}

export function NotificationBell({ allHref }: Props) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const { data: count } = useQuery({
    queryKey: ['notifications', 'unread'],
    queryFn: () => api.get<{ unread: number }>('/notifications/unread-count'),
    refetchInterval: 60_000,
  });
  const { data: list } = useQuery({
    queryKey: ['notifications', 'preview'],
    queryFn: () => api.get<Paged<Notification> & { unread: number }>('/notifications', { pageSize: 6 }),
    enabled: open,
  });

  const readAll = useMutation({
    mutationFn: () => api.post('/notifications/read-all'),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
  const readOne = useMutation({
    mutationFn: (id: string) => api.post(`/notifications/${id}/read`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });

  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open]);

  const unread = count?.unread ?? 0;

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} className="btn btn-ghost btn-icon relative" aria-label="Notifications">
        <Bell className="h-5 w-5" />
        {unread > 0 && (
          <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} className="absolute right-0.5 top-0.5 grid min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] font-bold leading-4 text-on-primary">
            {unread > 9 ? '9+' : unread}
          </motion.span>
        )}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.97 }}
            className="card fixed inset-x-3 top-16 z-50 max-h-[70dvh] overflow-hidden shadow-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-96"
          >
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <p className="font-semibold">Notifications</p>
              {unread > 0 && (
                <button type="button" onClick={() => readAll.mutate()} className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline">
                  <CheckCheck className="h-3.5 w-3.5" />
                  {t('Tout marquer comme lu', 'Mark all as read')}
                </button>
              )}
            </div>
            <div className="max-h-[50dvh] overflow-y-auto">
              {!list?.items.length ? (
                <p className="px-4 py-10 text-center text-sm text-muted">{t('Aucune notification pour le moment.', 'No notifications yet.')}</p>
              ) : (
                list.items.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      if (!n.readAt) readOne.mutate(n.id);
                      setOpen(false);
                      if (n.url) router.push(n.url);
                    }}
                    className={cx('flex w-full gap-3 border-b border-line/60 px-4 py-3 text-left transition-colors last:border-0 hover:bg-soft/60', !n.readAt && 'bg-primary/5')}
                  >
                    <span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.readAt ? 'bg-transparent' : 'bg-primary')} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{n.title}</span>
                      <span className="line-clamp-2 text-xs text-muted">{n.body}</span>
                      <span className="mt-1 block text-[11px] text-muted/80">{relativeTime(n.createdAt, locale)}</span>
                    </span>
                  </button>
                ))
              )}
            </div>
            <Link href={allHref} onClick={() => setOpen(false)} className="block border-t border-line px-4 py-3 text-center text-sm font-medium text-primary hover:bg-soft/60">
              {t('Voir tout', 'See all')}
            </Link>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
