'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { BellRing, CheckCircle2, Clock, Euro, MailCheck, Settings, ShoppingCart, TrendingUp, UserRound } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import type { Localized, Paged } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Badge, EmptyState, ErrorState, SkeletonCards } from '@/components/ui/feedback';
import { PageHeader, Pagination, StatCard, Tabs } from '@/components/ui/layout-bits';
import { useConfirm } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';

interface Line { name: Localized; variantName: Localized | string | null; quantity: number; unitCents: number; totalCents: number }
interface AbandonedCart {
  id: string;
  email: string | null;
  name: string | null;
  isGuest: boolean;
  items: Line[];
  totalCents: number;
  updatedAt: string;
  remindedAt: string | null;
  recovered: boolean;
}
interface Cfg { enabled: boolean; hours: number; promoCode: string | null }
interface Stats extends Cfg { abandoned: number; abandonedValueCents: number; reminded: number; recovered: number; recoveredCents: number; recoveryRate: number }
type Filter = 'all' | 'waiting' | 'reminded';

export default function AbandonedCartsPage() {
  const { t, L, money, dateTime } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [filter, setFilter] = useState<Filter>('all');
  const [page, setPage] = useState(1);

  const stats = useQuery({ queryKey: ['admin', 'carts-stats'], queryFn: () => api.get<Stats>('/admin/carts/abandoned/stats') });
  const list = useQuery({
    queryKey: ['admin', 'carts', filter, page],
    queryFn: () => api.get<Paged<AbandonedCart> & { settings: Cfg }>('/admin/carts/abandoned', { page, pageSize: 12, status: filter === 'all' ? undefined : filter }),
    placeholderData: (p) => p,
  });

  const remind = useMutation({
    mutationFn: (id: string) => api.post<{ sent: boolean }>(`/admin/carts/abandoned/${id}/remind`, {}),
    onSuccess: (r) => {
      r.sent ? toast.success(t('Relance envoyée', 'Reminder sent')) : toast.warning(t('Impossible d’envoyer : adresse e-mail manquante', 'Cannot send: missing e-mail address'));
      qc.invalidateQueries({ queryKey: ['admin', 'carts'] });
      qc.invalidateQueries({ queryKey: ['admin', 'carts-stats'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const s = stats.data;
  const cfg = list.data?.settings ?? s;

  return (
    <>
      <PageHeader
        title={t('Paniers abandonnés', 'Abandoned carts')}
        description={t('Les paniers remplis puis laissés de côté sur les 30 derniers jours, et leur relance par e-mail.', 'Carts filled then left behind over the last 30 days, and their e-mail reminders.')}
        actions={<Link href="/admin/reglages"><Button variant="outline" icon={Settings}>{t('Régler la relance', 'Reminder settings')}</Button></Link>}
      />

      {cfg && (
        <div className={`mb-6 flex flex-wrap items-center gap-3 rounded-2xl border p-4 text-sm ${cfg.enabled ? 'border-ok/30 bg-ok/8' : 'border-line bg-soft'}`}>
          <BellRing className={`h-5 w-5 ${cfg.enabled ? 'text-ok' : 'text-muted'}`} />
          {cfg.enabled ? (
            <p>
              {t(`Relance automatique active : un e-mail est envoyé ${cfg.hours} h après l’abandon`, `Automatic reminder on: an e-mail is sent ${cfg.hours} h after abandonment`)}
              {cfg.promoCode ? <> {t('avec le code', 'with code')} <Badge tone="primary">{cfg.promoCode}</Badge></> : '.'}
            </p>
          ) : (
            <p>{t('La relance automatique est désactivée. Vous pouvez relancer manuellement.', 'Automatic reminders are off. You can still remind manually.')}</p>
          )}
        </div>
      )}

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={t('Paniers abandonnés', 'Abandoned carts')} value={s?.abandoned ?? 0} icon={ShoppingCart} hint={t('30 derniers jours', 'Last 30 days')} />
        <StatCard label={t('Valeur en attente', 'Value waiting')} value={(s?.abandonedValueCents ?? 0) / 100} format={(n) => money(Math.round(n * 100))} icon={Euro} tone="warn" delay={0.05} />
        <StatCard label={t('Paniers récupérés', 'Recovered carts')} value={s?.recovered ?? 0} icon={CheckCircle2} tone="ok" delay={0.1} hint={s ? `${s.recoveryRate} % ${t('des relances', 'of reminders')}` : undefined} />
        <StatCard label={t('Chiffre d’affaires récupéré', 'Revenue recovered')} value={(s?.recoveredCents ?? 0) / 100} format={(n) => money(Math.round(n * 100))} icon={TrendingUp} tone="ok" delay={0.15} />
      </div>

      <Tabs value={filter} onChange={(k) => { setFilter(k as Filter); setPage(1); }} tabs={[{ key: 'all', label: t('Tous', 'All') }, { key: 'waiting', label: t('Pas encore relancés', 'Not reminded') }, { key: 'reminded', label: t('Relancés', 'Reminded') }]} />

      <div className="mt-5">
        {list.isError ? (
          <ErrorState onRetry={() => list.refetch()} />
        ) : list.isLoading ? (
          <SkeletonCards count={3} className="!grid-cols-1" />
        ) : !list.data?.items.length ? (
          <div className="card"><EmptyState icon={ShoppingCart} title={t('Aucun panier abandonné', 'No abandoned carts')} text={t('Bonne nouvelle : toutes vos clientes vont au bout de leur commande !', 'Good news: every customer completes their order!')} /></div>
        ) : (
          <>
            <div className="grid gap-2.5 sm:gap-4 lg:grid-cols-2">
              {list.data.items.map((c, i) => (
                <motion.article key={c.id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.04 }} className="card flex flex-col gap-2 p-3 sm:gap-3 sm:p-5">
                  <header className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary/12 text-primary sm:h-10 sm:w-10"><UserRound className="h-4 w-4 sm:h-5 sm:w-5" /></span>
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{c.name ?? c.email ?? t('Visiteuse', 'Visitor')}</p>
                        <p className="truncate text-xs text-muted">{c.name ? c.email : c.isGuest ? t('Sans compte', 'No account') : ''}</p>
                      </div>
                    </div>
                    <p className="shrink-0 text-base font-semibold text-primary sm:text-lg">{money(c.totalCents)}</p>
                  </header>

                  <ul className="space-y-0.5 text-[13px] sm:space-y-1 sm:text-sm">
                    {c.items.slice(0, 4).map((l, n) => (
                      <li key={n} className="flex justify-between gap-3">
                        <span className="truncate">{l.quantity} × {L(l.name)}{l.variantName ? <span className="text-muted"> · {typeof l.variantName === 'string' ? l.variantName : L(l.variantName)}</span> : null}</span>
                        <span className="shrink-0 text-muted">{money(l.totalCents)}</span>
                      </li>
                    ))}
                    {c.items.length > 4 && <li className="text-xs text-muted">+ {c.items.length - 4} {t('autre(s) article(s)', 'more item(s)')}</li>}
                  </ul>

                  <footer className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2 sm:pt-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                      <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{dateTime(c.updatedAt)}</span>
                      {c.recovered ? <Badge tone="success" dot>{t('Récupéré', 'Recovered')}</Badge> : c.remindedAt ? <Badge tone="info" dot>{t('Relancé', 'Reminded')} · {dateTime(c.remindedAt)}</Badge> : <Badge tone="warning" dot>{t('À relancer', 'To remind')}</Badge>}
                    </div>
                    {!c.recovered && (
                      <Button
                        size="sm"
                        variant={c.remindedAt ? 'outline' : 'primary'}
                        icon={MailCheck}
                        disabled={!c.email}
                        loading={remind.isPending && remind.variables === c.id}
                        onClick={async () => {
                          if (c.remindedAt && !(await confirm({ title: t('Relancer à nouveau ?', 'Remind again?'), message: t('Cette cliente a déjà reçu une relance.', 'This customer already received a reminder.') }))) return;
                          remind.mutate(c.id);
                        }}
                      >
                        {c.remindedAt ? t('Relancer encore', 'Remind again') : t('Relancer', 'Remind')}
                      </Button>
                    )}
                  </footer>
                </motion.article>
              ))}
            </div>
            <Pagination page={list.data.page} pageCount={list.data.pageCount} total={list.data.total} onPage={setPage} />
          </>
        )}
      </div>
    </>
  );
}
