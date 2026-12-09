'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { Archive, ChevronDown, Inbox, Mail, MailOpen, Phone, Trash2 } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { cx, relativeTime } from '@/lib/format';
import { useDebounce } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import type { Paged } from '@/lib/types';
import { Avatar } from '@/components/brand/brand';
import { Button, btnClass } from '@/components/ui/button';
import { EmptyState, ErrorState, SkeletonCards } from '@/components/ui/feedback';
import { FilterBar, PageHeader, Pagination, Tabs } from '@/components/ui/layout-bits';
import { useConfirm } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';

type Status = 'NEW' | 'READ' | 'ARCHIVED';
interface Msg { id: string; name: string; email: string; phone: string | null; subject: string | null; message: string; status: Status; createdAt: string }

export default function MessagesPage() {
  const { t, dateTime, locale } = useI18n();
  const relative = (v: string) => relativeTime(v, locale);
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useState<Status>('NEW');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const q = useDebounce(search);
  const params = { status: tab, page, pageSize: 20, q: q || undefined };
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['admin', 'messages', params], queryFn: () => api.get<Paged<Msg> & { unread: number }>('/admin/messages', params), placeholderData: (p) => p });
  const done = () => { qc.invalidateQueries({ queryKey: ['admin', 'messages'] }); qc.invalidateQueries({ queryKey: ['admin', 'to-process'] }); };
  const err = (e: unknown) => toast.error(errorMessage(e));
  const setStatus = useMutation({ mutationFn: (v: { id: string; status: Status }) => api.patch(`/admin/messages/${v.id}/status`, { status: v.status }), onSuccess: done, onError: err });
  const remove = useMutation({ mutationFn: (id: string) => api.del(`/admin/messages/${id}`), onSuccess: () => { toast.success(t('Message supprimé', 'Message deleted')); done(); }, onError: err });

  return (
    <>
      <PageHeader title={t('Messages', 'Messages')} description={t('Messages reçus depuis le formulaire de contact du site.', 'Messages received from the site contact form.')} />
      <Tabs value={tab} onChange={(k) => { setTab(k); setPage(1); setOpenId(null); }} tabs={[{ key: 'NEW', label: t('Nouveaux', 'New'), count: data?.unread }, { key: 'READ', label: t('Lus', 'Read') }, { key: 'ARCHIVED', label: t('Archivés', 'Archived') }]} />
      <FilterBar search={search} onSearch={(v) => { setSearch(v); setPage(1); }} />
      {isError ? <ErrorState onRetry={() => refetch()} /> : isLoading ? <SkeletonCards count={3} className="!grid-cols-1" /> : !data?.items.length ? (
        <div className="card"><EmptyState icon={Inbox} title={t('Aucun message', 'No messages')} /></div>
      ) : (
        <>
          <div className="space-y-2 sm:space-y-3">
            {data.items.map((m, i) => {
              const open = openId === m.id;
              return (
                <motion.article key={m.id} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.03 }} className={cx('card overflow-hidden', m.status === 'NEW' && 'ring-1 ring-primary/30')}>
                  <button type="button" className="flex w-full items-center gap-3 px-3 py-2.5 text-left sm:p-4" onClick={() => { setOpenId(open ? null : m.id); if (!open && m.status === 'NEW') setStatus.mutate({ id: m.id, status: 'READ' }); }}>
                    <Avatar name={m.name} className="h-9 w-9 text-sm sm:h-10 sm:w-10" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2"><span className={cx('truncate', m.status === 'NEW' ? 'font-semibold' : 'font-medium')}>{m.name}</span>{m.status === 'NEW' && <span className="h-2 w-2 rounded-full bg-primary" />}<span className="ml-auto shrink-0 text-[11px] font-normal text-muted sm:hidden">{relative(m.createdAt)}</span></span>
                      <span className="block truncate text-[13px] text-muted sm:text-sm">{m.subject ? `${m.subject} — ` : ''}{m.message}</span>
                    </span>
                    <span className="hidden shrink-0 text-xs text-muted sm:block">{relative(m.createdAt)}</span>
                    <ChevronDown className={cx('h-5 w-5 shrink-0 text-muted transition', open && 'rotate-180')} />
                  </button>
                  <AnimatePresence initial={false}>
                    {open && (
                      <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                        <div className="space-y-4 border-t border-line p-4">
                          <p className="whitespace-pre-wrap text-sm leading-relaxed">{m.message}</p>
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted"><span>{dateTime(m.createdAt)}</span><a href={`mailto:${m.email}`} className="hover:text-primary">{m.email}</a>{m.phone && <a href={`tel:${m.phone}`} className="hover:text-primary">{m.phone}</a>}</div>
                          <div className="flex flex-wrap gap-2">
                            <a href={`mailto:${m.email}?subject=${encodeURIComponent(`Re: ${m.subject ?? ''}`)}`} className={btnClass('primary', 'sm')}><Mail className="h-4 w-4" />{t('Répondre', 'Reply')}</a>
                            {m.phone && <a href={`tel:${m.phone}`} className={btnClass('outline', 'sm')}><Phone className="h-4 w-4" />{t('Appeler', 'Call')}</a>}
                            {m.status !== 'READ' && <Button size="sm" variant="outline" icon={MailOpen} onClick={() => setStatus.mutate({ id: m.id, status: 'READ' })}>{t('Marquer lu', 'Mark read')}</Button>}
                            {m.status !== 'ARCHIVED' && <Button size="sm" variant="outline" icon={Archive} onClick={() => setStatus.mutate({ id: m.id, status: 'ARCHIVED' })}>{t('Archiver', 'Archive')}</Button>}
                            <Button size="sm" variant="ghost" icon={Trash2} className="ml-auto text-bad" onClick={async () => { if (await confirm({ title: t('Supprimer ce message ?', 'Delete this message?'), danger: true })) remove.mutate(m.id); }}>{t('Supprimer', 'Delete')}</Button>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.article>
              );
            })}
          </div>
          <Pagination page={data.page} pageCount={data.pageCount} total={data.total} onPage={setPage} />
        </>
      )}
    </>
  );
}
