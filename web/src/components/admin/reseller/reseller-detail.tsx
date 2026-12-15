'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Ban, Check, Copy, Link2, Mail, MailWarning, RefreshCw, MessageSquare, Phone, RotateCcw, Send, Trash2, UserRound, XCircle } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { STATUS_LABELS, type ResellerProfile } from '@/lib/reseller';
import { Button } from '@/components/ui/button';
import { Badge, ErrorState, PageLoader } from '@/components/ui/feedback';
import { Field, Input, Switch, Textarea } from '@/components/ui/form';
import { PageHeader, Section } from '@/components/ui/layout-bits';
import { Modal, useConfirm } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';
import { LockedForm } from '../bits';
import { ResellerFields, toForm, type ResellerForm } from './reseller-fields';

type Detail = ResellerProfile & {
  account: { id: string; email: string; role: string; hasPassword: boolean; emailVerified: boolean; createdAt: string; linked: boolean } | null;
  emails?: { id: string; templateKey: string; subject: string; status: string; error: string | null; createdAt: string }[];
  mail?: { queued: boolean; sent?: boolean; error?: string };
  orderCount: number;
  revenueCents: number;
  orders: { id: string; number: string; status: string; paymentStatus: string; totalCents: number; createdAt: string }[];
};

export function ResellerDetail({ id }: { id: string }) {
  const { t } = useI18n();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['admin', 'reseller', id], queryFn: () => api.get<Detail>(`/admin/resellers/${id}`) });
  if (isLoading) return <PageLoader />;
  if (isError || !data) return <ErrorState message={t('Fiche introuvable.', 'Record not found.')} onRetry={() => refetch()} />;
  // La clé remet le formulaire à jour après chaque changement enregistré côté serveur
  return <Content key={`${data.id}-${data.status}`} r={data} />;
}

function Content({ r }: { r: Detail }) {
  const { t, money, date, dateTime } = useI18n();
  const { isAdmin } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const router = useRouter();
  const qc = useQueryClient();
  const initial = () => ({ form: toForm(r), custom: r.customDiscountPercent == null ? '' : String(r.customDiscountPercent), show: r.showInLocator });
  const [state, setState] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [decision, setDecision] = useState<'reject' | 'suspend' | null>(null);
  const [reason, setReason] = useState('');

  const refresh = (data?: Detail) => {
    if (data?.id) qc.setQueryData(['admin', 'reseller', r.id], data);
    qc.invalidateQueries({ queryKey: ['admin'] });
  };

  const run = async (action: string, done: string, body?: unknown) => {
    setBusy(action);
    try {
      const res = await api.post<Detail & { sent?: boolean }>(`/admin/resellers/${r.id}/${action}`, body);
      refresh(res);
      if ((action === 'approve' || action === 'resend') && res.mail && !res.mail.queued && !res.mail.sent) {
        toast.warning(t('Action faite, mais l’e-mail n’est pas parti : ', 'Done, but the email was not sent: ') + (res.mail.error ?? t('envoi indisponible', 'sending unavailable')) + t('. Copiez le lien d’accès pour le transmettre vous-même.', '. Copy the access link and send it yourself.'));
      } else toast.success(done);
      setDecision(null);
      setReason('');
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const copyLink = async () => {
    setBusy('access-link');
    try {
      const res = await api.post<{ link: string; needsPassword: boolean }>(`/admin/resellers/${r.id}/access-link`);
      try {
        await navigator.clipboard.writeText(res.link);
        toast.success(res.needsPassword ? t('Lien copié (valable 72 h) : il permet de choisir le mot de passe', 'Link copied (valid 72 h): it lets them choose a password') : t('Lien copié', 'Link copied'));
      } catch {
        window.prompt(t('Copiez ce lien :', 'Copy this link:'), res.link);
      }
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const approve = async () => {
    const ok = await confirm({
      title: t(`Valider ${r.companyName} ?`, `Approve ${r.companyName}?`),
      message: r.account?.hasPassword
        ? t('Son compte client existant devient un compte revendeur. Un e-mail de bienvenue lui est envoyé.', 'The existing customer account becomes a reseller account. A welcome email is sent.')
        : t(`Un e-mail est envoyé à ${r.email} pour choisir son mot de passe.`, `An email is sent to ${r.email} to choose a password.`),
      confirmLabel: t('Valider', 'Approve'),
    });
    if (ok) await run('approve', t('Revendeur validé', 'Reseller approved'));
  };

  const remove = async () => {
    if (!(await confirm({ title: t('Supprimer cette fiche ?', 'Delete this record?'), message: t('Le compte client et les factures sont conservés.', 'The customer account and invoices are kept.'), confirmLabel: t('Supprimer', 'Delete'), danger: true }))) return;
    try {
      await api.del(`/admin/resellers/${r.id}`);
      qc.invalidateQueries({ queryKey: ['admin'] });
      router.replace('/admin/revendeurs');
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const save = async () => {
    const { email: _email, ...fields } = state.form as ResellerForm;
    const data = await api.patch<Detail>(`/admin/resellers/${r.id}`, { ...fields, customDiscountPercent: state.custom ? Number(state.custom) : null, showInLocator: state.show });
    setEditing(false);
    refresh(data);
    toast.success(t('Fiche enregistrée', 'Record saved'));
  };

  const status = STATUS_LABELS[r.status];

  return (
    <>
      <PageHeader back={{ href: '/admin/revendeurs', label: t('Revendeurs', 'Resellers') }} title={r.companyName} actions={<Badge tone={status.tone} dot>{t(status.fr, status.en)}</Badge>} description={t(`Demande du ${date(r.createdAt)}`, `Applied on ${date(r.createdAt)}`)} />

      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="card mb-4 space-y-3 p-4">
        <div className="flex flex-wrap gap-2">
          <a href={`tel:${r.phone.replace(/\s/g, '')}`} className="btn btn-outline btn-sm"><Phone className="h-4 w-4" />{t('Appeler', 'Call')}</a>
          <a href={`mailto:${r.email}`} className="btn btn-outline btn-sm"><Mail className="h-4 w-4" />E-mail</a>
        </div>
        {r.message && (
          <p className="flex gap-2 rounded-2xl bg-surface p-3 text-sm">
            <MessageSquare className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <span className="whitespace-pre-line break-words">{r.message}</span>
          </p>
        )}
        {r.volumeEstimate && <p className="text-sm text-muted">{t('Volume envisagé', 'Expected volume')} : <span className="text-ink">{r.volumeEstimate}</span></p>}
        {r.decisionReason && <p className="text-sm text-muted">{t('Motif communiqué', 'Reason sent')} : <span className="text-ink">{r.decisionReason}</span></p>}
        <div className="flex flex-wrap gap-2 border-t border-line pt-3">
          {(r.status === 'PENDING' || r.status === 'REJECTED') && <Button icon={Check} loading={busy === 'approve'} onClick={approve}>{t('Approuver', 'Approve')}</Button>}
          {r.status === 'PENDING' && <Button variant="outline" icon={XCircle} onClick={() => setDecision('reject')}>{t('Refuser', 'Decline')}</Button>}
          {r.status === 'APPROVED' && <Button variant="outline" icon={Send} loading={busy === 'resend'} onClick={() => run('resend', t('E-mail d’accès renvoyé', 'Access email sent again'))}>{t('Renvoyer l’accès', 'Resend access')}</Button>}
          {r.status === 'APPROVED' && <Button variant="danger" icon={Ban} onClick={() => setDecision('suspend')}>{t('Suspendre', 'Suspend')}</Button>}
          {r.status === 'SUSPENDED' && <Button icon={RotateCcw} loading={busy === 'reactivate'} onClick={() => run('reactivate', t('Revendeur réactivé', 'Reseller reactivated'))}>{t('Réactiver', 'Reactivate')}</Button>}
          {r.status !== 'APPROVED' && <Button variant="ghost" icon={Trash2} onClick={remove}>{t('Supprimer', 'Delete')}</Button>}
        </div>
        {r.status === 'APPROVED' && !r.termsAcceptedAt && <p className="text-sm text-warn">{t('Les conditions revendeurs ne sont pas encore acceptées : le tarif pro s’activera après leur acceptation dans son espace.', 'Reseller terms not accepted yet: trade pricing starts once accepted in their area.')}</p>}
      </motion.div>

      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <LockedForm
          editing={editing}
          onEdit={() => setEditing(true)}
          onCancel={() => { setState(initial()); setEditing(false); }}
          onSave={save}
        >
          <Section title={t('Fiche revendeur', 'Reseller record')}>
            <ResellerFields value={state.form} onChange={(form) => setState((s) => ({ ...s, form }))} lockEmail />
          </Section>
          <Section title={t('Conditions particulières', 'Special terms')}>
            <Field label={t('Remise négociée (%)', 'Negotiated discount (%)')} hint={t('Vide : remise du palier atteint. Le minimum de commande reste applicable.', 'Empty: tier discount. The order minimum still applies.')}>
              <Input inputMode="numeric" value={state.custom} placeholder="—" onChange={(e) => setState((s) => ({ ...s, custom: e.target.value.replace(/\D/g, '').slice(0, 2) }))} />
            </Field>
            <div className="mt-4">
              <Switch checked={state.show} onChange={(show) => setState((s) => ({ ...s, show }))} label={t('Visible sur « Où nous trouver »', 'Shown on “Where to find us”')} description={r.publicCity ? [r.publicName, r.publicCity].filter(Boolean).join(' · ') : t('Le revendeur doit d’abord remplir sa fiche publique.', 'The reseller must fill in the public details first.')} />
            </div>
          </Section>
        </LockedForm>

        <div className="space-y-4">
          <Section title={t('Compte client', 'Customer account')}>
            {r.account ? (
              <div className="space-y-2 text-sm">
                <p className="flex items-center gap-2"><UserRound className="h-4 w-4 shrink-0 text-primary" /><span className="break-all">{r.account.email}</span></p>
                <p className="text-muted">{t('Créé le', 'Created')} {date(r.account.createdAt)}</p>
                <p className="flex flex-wrap gap-1.5">
                  <Badge tone={r.account.emailVerified ? 'success' : 'warning'}>{r.account.emailVerified ? t('E-mail confirmé', 'Email verified') : t('E-mail non confirmé', 'Email unverified')}</Badge>
                  <Badge tone={r.account.hasPassword ? 'success' : 'neutral'}>{r.account.hasPassword ? t('Accès activé', 'Access active') : t('Mot de passe à choisir', 'Password pending')}</Badge>
                </p>
                {r.account.role === 'CUSTOMER' && <Link href={`/admin/clientes/${r.account.id}`} className="inline-block font-medium text-primary underline">{t('Voir la fiche cliente', 'Open customer record')}</Link>}
              </div>
            ) : (
              <p className="text-sm text-muted">{t('Aucun compte : il sera créé à la validation.', 'No account yet: created on approval.')}</p>
            )}
          </Section>
          {r.status === 'APPROVED' && (
            <Section title={t('E-mails d’accès', 'Access emails')} description={t('Ce que le serveur a réellement envoyé à ce revendeur', 'What the server really sent to this reseller')}>
              <div className="space-y-3 text-sm">
                {r.emails?.length ? (
                  <ul className="space-y-2">
                    {r.emails.map((m) => (
                      <li key={m.id} className="flex items-start gap-2">
                        {m.status === 'SENT' ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-ok" /> : <MailWarning className="mt-0.5 h-4 w-4 shrink-0 text-danger" />}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{m.subject}</span>
                          <span className="block text-xs text-muted">{dateTime(m.createdAt)} · {m.status === 'SENT' ? t('Remis au fournisseur d’e-mail', 'Handed to the email provider') : t('Échec', 'Failed')}</span>
                          {m.error && <span className="mt-0.5 block break-words text-xs text-danger">{m.error}</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-muted">{t('Aucun envoi enregistré pour l’instant. Les échecs sont réessayés pendant quelques minutes avant d’apparaître ici.', 'No email recorded yet. Failures are retried for a few minutes before showing up here.')}</p>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" icon={RefreshCw} onClick={() => qc.invalidateQueries({ queryKey: ['admin', 'reseller', r.id] })}>{t('Actualiser', 'Refresh')}</Button>
                  {isAdmin && <Button size="sm" variant="outline" icon={Link2} loading={busy === 'access-link'} onClick={copyLink}>{t('Copier le lien d’accès', 'Copy access link')}</Button>}
                </div>
              </div>
            </Section>
          )}
          <Section title={t('Commandes pro', 'Trade orders')} description={`${r.orderCount} · ${money(r.revenueCents)}`}>
            {r.orders.length ? (
              <ul className="divide-y divide-line">
                {r.orders.map((o) => (
                  <li key={o.id}>
                    <Link href={`/admin/commandes/${o.id}`} className="flex items-center justify-between gap-2 py-2.5 text-sm hover:text-primary">
                      <span><span className="block font-medium">{o.number}</span><span className="block text-xs text-muted">{dateTime(o.createdAt)}</span></span>
                      <span className="text-right"><span className="block font-semibold">{money(o.totalCents)}</span><span className="block text-xs text-muted">{o.status === 'CANCELLED' ? t('Annulée', 'Cancelled') : o.paymentStatus === 'PAID' ? t('Payée', 'Paid') : t('Non payée', 'Unpaid')}</span></span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">{t('Aucune commande pour le moment.', 'No orders yet.')}</p>
            )}
          </Section>
        </div>
      </div>

      <Modal
        open={!!decision}
        onClose={() => setDecision(null)}
        title={decision === 'reject' ? t('Refuser la demande', 'Decline the application') : t('Suspendre l’accès', 'Suspend access')}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setDecision(null)}>{t('Annuler', 'Cancel')}</Button>
            <Button variant="danger" loading={busy === decision} onClick={() => decision && run(decision, decision === 'reject' ? t('Demande refusée', 'Application declined') : t('Accès suspendu', 'Access suspended'), { reason })}>{t('Confirmer', 'Confirm')}</Button>
          </>
        }
      >
        <Field label={t('Motif (envoyé à la personne, facultatif)', 'Reason (sent to the person, optional)')}>
          <Textarea maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </Modal>
    </>
  );
}
