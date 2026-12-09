'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { MailPlus, Pencil, Save, Send, ShieldCheck, UserPlus, Users } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import type { PublicUser } from '@/lib/types';
import { Avatar } from '@/components/brand/brand';
import { Button } from '@/components/ui/button';
import { Badge, EmptyState, ErrorState, SkeletonCards } from '@/components/ui/feedback';
import { Field, Input, SegmentedControl, Switch } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/layout-bits';
import { Drawer, Modal } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';

interface Member extends PublicUser { active: boolean; invitationPending: boolean }
type Role = 'ADMIN' | 'STAFF';

export default function TeamPage() {
  const { t, date } = useI18n();
  const { user, isAdmin } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [invite, setInvite] = useState<{ email: string; firstName: string; lastName: string; role: Role; permissions: string[] } | null>(null);
  const [edit, setEdit] = useState<{ member: Member; role: Role; permissions: string[]; active: boolean } | null>(null);
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['admin', 'team'], queryFn: () => api.get<Member[]>('/admin/team'), enabled: isAdmin });
  const { data: perms } = useQuery({ queryKey: ['admin', 'team-permissions'], queryFn: () => api.get<string[]>('/admin/team/permissions'), enabled: isAdmin });
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin', 'team'] });
  const err = (e: unknown) => toast.error(errorMessage(e));

  const label = (p: string) => ({ catalog: t('Catalogue', 'Catalogue'), orders: t('Commandes', 'Orders'), shipping: t('Expéditions', 'Shipping'), agenda: t('Agenda et prestations', 'Agenda and services'), customers: t('Clientes', 'Customers'), content: t('Contenu du site', 'Site content'), marketing: t('Promotions et newsletter', 'Promotions and newsletter'), settings: t('Réglages', 'Settings'), reports: t('Statistiques', 'Reports') })[p] ?? p;

  const send = useMutation({
    mutationFn: (v: NonNullable<typeof invite>) => {
      if (!/^\S+@\S+\.\S+$/.test(v.email)) throw new Error(t('Adresse e-mail invalide', 'Invalid email address'));
      return api.post('/admin/team/invite', { email: v.email.trim(), firstName: v.firstName.trim() || undefined, lastName: v.lastName.trim() || undefined, role: v.role, ...(v.role === 'STAFF' ? { permissions: v.permissions } : {}) });
    },
    onSuccess: () => { toast.success(t('Invitation envoyée par e-mail', 'Invitation sent by email')); setInvite(null); refresh(); },
    onError: err,
  });
  const update = useMutation({
    mutationFn: (v: NonNullable<typeof edit>) => api.patch(`/admin/team/${v.member.id}`, { role: v.role, active: v.active, ...(v.role === 'STAFF' ? { permissions: v.permissions } : {}) }),
    onSuccess: () => { toast.success(t('Membre mis à jour', 'Member updated')); setEdit(null); refresh(); },
    onError: err,
  });
  const resend = useMutation({ mutationFn: (id: string) => api.post(`/admin/team/${id}/resend-invitation`), onSuccess: () => toast.success(t('Invitation renvoyée', 'Invitation re-sent')), onError: err });

  if (!isAdmin) return <div className="card"><EmptyState icon={ShieldCheck} title={t('Réservé aux administratrices', 'Administrators only')} /></div>;
  const toggle = (list: string[], p: string) => (list.includes(p) ? list.filter((x) => x !== p) : [...list, p]);

  const PermGrid = ({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) => (
    <div className="grid gap-2 sm:grid-cols-2">
      {(perms ?? []).map((p) => (
        <button key={p} type="button" onClick={() => onChange(toggle(value, p))} className={cx('flex items-center gap-2 rounded-2xl border px-3 py-2.5 text-left text-sm transition-colors', value.includes(p) ? 'border-primary bg-primary/10 text-primary' : 'border-line hover:bg-soft')}>
          <span className={cx('grid h-5 w-5 place-items-center rounded-md border text-[11px]', value.includes(p) ? 'border-primary bg-primary text-white' : 'border-line')}>{value.includes(p) ? '✓' : ''}</span>{label(p)}
        </button>
      ))}
    </div>
  );

  return (
    <>
      <PageHeader title={t('Équipe', 'Team')} description={t('Invitez vos collaboratrices et choisissez ce que chacune peut faire. Une administratrice a tous les droits.', 'Invite teammates and choose what each can do. Administrators have every right.')} actions={<Button icon={UserPlus} onClick={() => setInvite({ email: '', firstName: '', lastName: '', role: 'STAFF', permissions: ['orders', 'agenda'] })}>{t('Inviter', 'Invite')}</Button>} />
      {isError ? <ErrorState onRetry={() => refetch()} /> : isLoading ? <SkeletonCards count={3} /> : !data?.length ? <div className="card"><EmptyState icon={Users} title={t('Personne pour le moment', 'Nobody yet')} /></div> : (
        <div className="grid gap-2.5 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
          {data.map((m, i) => {
            const name = `${m.firstName ?? ''} ${m.lastName ?? ''}`.trim() || m.email;
            return (
              <motion.div key={m.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 10) * 0.04 }} whileHover={{ y: -3 }} className={cx('card flex flex-col gap-2 p-3 sm:gap-4 sm:p-5', !m.active && 'opacity-60')}>
                <div className="flex items-center gap-3">
                  <Avatar name={name} className="h-10 w-10 sm:h-12 sm:w-12" />
                  <div className="min-w-0 flex-1"><h3 className="truncate font-medium">{name}{m.id === user?.id && <span className="ml-1 text-xs text-muted">({t('vous', 'you')})</span>}</h3><p className="truncate text-xs text-muted">{m.email}</p></div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge tone={m.role === 'ADMIN' ? 'primary' : 'neutral'}>{m.role === 'ADMIN' ? t('Administratrice', 'Administrator') : t('Équipe', 'Staff')}</Badge>
                  {!m.active && <Badge tone="danger">{t('Désactivée', 'Disabled')}</Badge>}
                  {m.invitationPending && <Badge tone="warning">{t('Invitation en attente', 'Invitation pending')}</Badge>}
                </div>
                {m.role === 'STAFF' && <p className="text-xs text-muted">{m.permissions.length ? m.permissions.map(label).join(' · ') : t('Aucun droit', 'No rights')}</p>}
                <div className="mt-auto flex items-center justify-between gap-2 text-xs text-muted">
                  <span>{m.lastLoginAt ? `${t('Connectée', 'Last seen')} ${date(m.lastLoginAt)}` : t('Jamais connectée', 'Never signed in')}</span>
                  <div className="flex gap-1">
                    {m.invitationPending && <Button variant="ghost" size="sm" icon={Send} loading={resend.isPending && resend.variables === m.id} onClick={() => resend.mutate(m.id)}>{t('Renvoyer', 'Resend')}</Button>}
                    <Button variant="outline" size="sm" icon={Pencil} onClick={() => setEdit({ member: m, role: m.role as Role, permissions: m.permissions, active: m.active })}>{t('Droits', 'Rights')}</Button>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      <Modal open={!!invite} onClose={() => setInvite(null)} title={t('Inviter une collaboratrice', 'Invite a teammate')} description={t('Elle reçoit un e-mail pour créer son mot de passe.', 'She receives an email to set her password.')} size="lg"
        footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setInvite(null)}>{t('Annuler', 'Cancel')}</Button><Button icon={MailPlus} loading={send.isPending} onClick={() => invite && send.mutate(invite)}>{t('Envoyer l’invitation', 'Send invitation')}</Button></div>}>
        {invite && (
          <div className="space-y-4">
            <Field label="E-mail" required><Input type="email" value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value })} autoFocus /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('Prénom', 'First name')}><Input value={invite.firstName} onChange={(e) => setInvite({ ...invite, firstName: e.target.value })} /></Field>
              <Field label={t('Nom', 'Last name')}><Input value={invite.lastName} onChange={(e) => setInvite({ ...invite, lastName: e.target.value })} /></Field>
            </div>
            <Field label={t('Rôle', 'Role')}><SegmentedControl value={invite.role} onChange={(v) => setInvite({ ...invite, role: v })} options={[{ value: 'STAFF', label: t('Équipe (droits au choix)', 'Staff (custom rights)') }, { value: 'ADMIN', label: t('Administratrice', 'Administrator') }]} /></Field>
            {invite.role === 'STAFF' && <Field label={t('Ce qu’elle peut gérer', 'What she can manage')}><PermGrid value={invite.permissions} onChange={(v) => setInvite({ ...invite, permissions: v })} /></Field>}
          </div>
        )}
      </Modal>

      <Drawer open={!!edit} onClose={() => setEdit(null)} title={edit ? `${edit.member.firstName ?? ''} ${edit.member.lastName ?? ''}`.trim() || edit.member.email : ''}
        footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setEdit(null)}>{t('Annuler', 'Cancel')}</Button><Button icon={Save} loading={update.isPending} onClick={() => edit && update.mutate(edit)}>{t('Enregistrer', 'Save')}</Button></div>}>
        {edit && (
          <div className="space-y-5">
            {edit.member.id === user?.id && <p className="rounded-2xl bg-soft p-3 text-sm text-muted">{t('Vous ne pouvez pas changer votre propre rôle ni vous désactiver.', 'You cannot change your own role or disable yourself.')}</p>}
            <Field label={t('Rôle', 'Role')}><SegmentedControl value={edit.role} onChange={(v) => setEdit({ ...edit, role: v })} options={[{ value: 'STAFF', label: t('Équipe', 'Staff') }, { value: 'ADMIN', label: t('Administratrice', 'Administrator') }]} /></Field>
            {edit.role === 'STAFF' && <Field label={t('Droits', 'Rights')}><PermGrid value={edit.permissions} onChange={(v) => setEdit({ ...edit, permissions: v })} /></Field>}
            <Switch checked={edit.active} onChange={(v) => setEdit({ ...edit, active: v })} label={t('Compte actif', 'Account active')} description={t('Désactivé : elle est déconnectée et ne peut plus entrer.', 'Disabled: she is signed out and can no longer sign in.')} />
            <p className="text-xs text-muted">{t('Les nouveaux droits s’appliquent à sa prochaine connexion.', 'New rights apply at her next sign-in.')}</p>
          </div>
        )}
      </Drawer>
    </>
  );
}
