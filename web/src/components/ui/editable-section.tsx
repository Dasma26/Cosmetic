'use client';

import { useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Pencil, X } from 'lucide-react';
import { cx } from '@/lib/format';
import { errorMessage } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { Button } from './button';
import { useToast } from './toast';

interface Props {
  title: ReactNode;
  description?: ReactNode;
  /** Appelé au clic sur « Enregistrer ». Une erreur levée garde la fiche ouverte. */
  onSave: () => Promise<unknown> | unknown;
  /** Appelé au clic sur « Annuler » : le parent remet ses valeurs d'origine */
  onCancel?: () => void;
  children: ReactNode | ((editing: boolean) => ReactNode);
  canEdit?: boolean;
  successMessage?: string;
  className?: string;
  /** Contenu supplémentaire dans l'en-tête (ex. badge) */
  badge?: ReactNode;
}

/**
 * Fiche de données enregistrées : tous les champs sont verrouillés tant que la personne
 * n'a pas pressé « Modifier ». Évite les modifications accidentelles, surtout sur mobile.
 */
export function EditableSection({ title, description, onSave, onCancel, children, canEdit = true, successMessage, className, badge }: Props) {
  const { t } = useI18n();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      await onSave();
      setEditing(false);
      toast.success(successMessage ?? t('Modifications enregistrées', 'Changes saved'));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const cancel = () => {
    onCancel?.();
    setEditing(false);
  };

  return (
    <motion.section layout className={cx('card overflow-hidden', editing && 'border-primary/50 shadow-[0_0_0_4px_color-mix(in_srgb,var(--c-primary)_10%,transparent)]', className)}>
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            {title}
            {badge}
          </h2>
          {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
        </div>
        {canEdit && (
          <AnimatePresence mode="wait" initial={false}>
            {editing ? (
              <motion.div key="actions" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} className="flex gap-2">
                <Button variant="outline" size="sm" icon={X} onClick={cancel} disabled={saving}>
                  {t('Annuler', 'Cancel')}
                </Button>
                <Button size="sm" icon={Check} onClick={save} loading={saving}>
                  {t('Enregistrer', 'Save')}
                </Button>
              </motion.div>
            ) : (
              <motion.div key="edit" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }}>
                <Button variant="outline" size="sm" icon={Pencil} onClick={() => setEditing(true)}>
                  {t('Modifier', 'Edit')}
                </Button>
              </motion.div>
            )}
          </AnimatePresence>
        )}
      </header>
      <fieldset disabled={!editing} className="m-0 min-w-0 border-0 p-5">
        {typeof children === 'function' ? children(editing) : children}
      </fieldset>
    </motion.section>
  );
}
