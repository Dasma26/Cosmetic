'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Calendar, ChevronRight, Clock } from 'lucide-react';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { appointmentStatusMeta } from '@/lib/status';
import type { Appointment, Paged } from '@/lib/types';
import { Badge, EmptyState, ErrorState, SkeletonCards } from '@/components/ui/feedback';
import { PageHeader, Pagination, Tabs } from '@/components/ui/layout-bits';

type Scope = 'upcoming' | 'past' | 'all';

export default function AppointmentsPage() {
  const { t, L, money, date, time } = useI18n();
  const [scope, setScope] = useState<Scope>('upcoming');
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['account', 'appointments', scope, page], queryFn: () => api.get<Paged<Appointment>>('/account/appointments', { scope, page, pageSize: 10 }), placeholderData: (p) => p });

  return (
    <>
      <PageHeader title={t('Mes rendez-vous', 'My appointments')} description={t('Consultez, déplacez ou annulez vos rendez-vous coiffure.', 'View, reschedule or cancel your hair appointments.')} />
      <Tabs
        className="mb-5"
        value={scope}
        onChange={(s) => {
          setScope(s);
          setPage(1);
        }}
        tabs={[
          { key: 'upcoming', label: t('À venir', 'Upcoming') },
          { key: 'past', label: t('Passés', 'Past') },
          { key: 'all', label: t('Tous', 'All') },
        ]}
      />
      {isError ? (
        <ErrorState onRetry={() => refetch()} />
      ) : isLoading ? (
        <SkeletonCards count={2} className="!grid-cols-1" />
      ) : !data?.items.length ? (
        <div className="card">
          <EmptyState icon={Calendar} title={scope === 'upcoming' ? t('Aucun rendez-vous à venir', 'No upcoming appointments') : t('Aucun rendez-vous', 'No appointments')} text={t('Vos rendez-vous apparaîtront ici dès votre première réservation.', 'Your appointments will appear here after your first booking.')} />
        </div>
      ) : (
        <>
          <div className="space-y-3">
            {data.items.map((a, i) => {
              const meta = appointmentStatusMeta(a.status, t);
              const d = new Date(a.startAt);
              return (
                <motion.div key={a.id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.04 }}>
                  <Link href={`/compte/rendez-vous/${a.id}`} className="card card-hover flex items-center gap-4 p-4">
                    <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-primary/12 text-center text-primary">
                      <div>
                        <p className="text-xl font-semibold leading-none">{d.getDate()}</p>
                        <p className="mt-1 text-[11px] font-medium uppercase">{date(d, { month: 'short' })}</p>
                      </div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate font-semibold">{L(a.service.name)}</p>
                        <Badge tone={meta.tone} dot>
                          {meta.label}
                        </Badge>
                      </div>
                      <p className="mt-1 flex items-center gap-1.5 text-sm text-muted">
                        <Clock className="h-3.5 w-3.5" />
                        {time(a.startAt)} – {time(a.endAt)} · {a.number}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-semibold">{money(a.priceCents)}</p>
                      <ChevronRight className="ml-auto mt-1 h-5 w-5 text-muted" />
                    </div>
                  </Link>
                </motion.div>
              );
            })}
          </div>
          <Pagination page={data.page} pageCount={data.pageCount} total={data.total} onPage={setPage} />
        </>
      )}
    </>
  );
}
