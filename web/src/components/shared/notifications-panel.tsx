'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, CalendarDays, CheckCheck, Megaphone, Package, Trash2, TriangleAlert } from 'lucide-react';
import { api } from '@/lib/api';
import { cx, relativeTime } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import type { Notification, Paged } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { EmptyState, SkeletonCards } from '@/components/ui/feedback';
import { Pagination } from '@/components/ui/layout-bits';

const ICONS: Record<string, typeof Bell> = { orders: Package, appointments: CalendarDays, stock: TriangleAlert, marketing: Megaphone };

/** Centre de notifications (espace cliente et administration) */
export function NotificationsPanel() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const { data, isLoading } = useQuery({ queryKey: ['notifications', 'list', page], queryFn: () => api.get<Paged<Notification> & { unread: number }>('/notifications', { page, pageSize: 15 }), placeholderData: (p) => p });
  const refresh = () => qc.invalidateQueries({ queryKey: ['notifications'] });
  const readAll = useMutation({ mutationFn: () => api.post('/notifications/read-all'), onSuccess: refresh });
  const readOne = useMutation({ mutationFn: (id: string) => api.post(`/notifications/${id}/read`), onSuccess: refresh });
  const remove = useMutation({ mutationFn: (id: string) => api.del(`/notifications/${id}`), onSuccess: refresh });

  return (
    <>
      <div className="mb-4 flex items-center justify-between">
        <p className="text-sm text-muted">{data ? t(`${data.unread} non lue(s)`, `${data.unread} unread`) : ''}</p>
        <Button variant="outline" size="sm" icon={CheckCheck} disabled={!data?.unread} loading={readAll.isPending} onClick={() => readAll.mutate()}>
          {t('Tout marquer comme lu', 'Mark all as read')}
        </Button>
      </div>
      {isLoading ? (
        <SkeletonCards count={3} className="!grid-cols-1" />
      ) : !data?.items.length ? (
        <div className="card">
          <EmptyState icon={Bell} title={t('Aucune notification', 'No notifications')} text={t('Les informations importantes apparaîtront ici.', 'Important updates will appear here.')} />
        </div>
      ) : (
        <>
          <ul className="space-y-2">
            <AnimatePresence initial={false}>
              {data.items.map((n) => {
                const Icon = ICONS[n.category] ?? Bell;
                return (
                  <motion.li key={n.id} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 40 }}>
                    <div className={cx('card flex items-start gap-3 p-4 transition', !n.readAt && 'border-primary/40 bg-primary/5')}>
                      <button
                        type="button"
                        className="flex min-w-0 flex-1 items-start gap-3 text-left"
                        onClick={() => {
                          if (!n.readAt) readOne.mutate(n.id);
                          if (n.url) router.push(n.url);
                        }}
                      >
                        <span className={cx('grid h-10 w-10 shrink-0 place-items-center rounded-2xl', n.readAt ? 'bg-soft text-muted' : 'bg-primary/15 text-primary')}>
                          <Icon className="h-5 w-5" />
                        </span>
                        <span className="min-w-0">
                          <span className="block font-medium">{n.title}</span>
                          <span className="mt-0.5 block text-sm text-muted">{n.body}</span>
                          <span className="mt-1 block text-xs text-muted/80">{relativeTime(n.createdAt, locale)}</span>
                        </span>
                      </button>
                      <button type="button" onClick={() => remove.mutate(n.id)} className="btn btn-ghost btn-icon shrink-0 text-muted hover:text-bad" aria-label={t('Supprimer', 'Delete')}>
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>
          <Pagination page={data.page} pageCount={data.pageCount} total={data.total} onPage={setPage} />
        </>
      )}
    </>
  );
}
