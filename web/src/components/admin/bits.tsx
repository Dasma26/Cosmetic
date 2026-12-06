'use client';

import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Pencil, Save, X } from 'lucide-react';
import { errorMessage } from '@/lib/api';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';

/**
 * Formulaire de fiche existante : tous les champs restent verrouillés (fieldset désactivé)
 * jusqu'au clic sur « Modifier ». Barre d'actions flottante en bas.
 */
export function LockedForm({ editing, onEdit, onCancel, onSave, children, canEdit = true, extra, saveLabel }: { editing: boolean; onEdit: () => void; onCancel: () => void; onSave: () => Promise<unknown> | unknown; children: ReactNode; canEdit?: boolean; extra?: ReactNode; saveLabel?: string }) {
  const { t } = useI18n();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      await onSave();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };
  return (
    <div>
      <fieldset disabled={!editing} className="min-w-0 space-y-6 border-0 p-0">
        {children}
      </fieldset>
      <div className="sticky bottom-3 z-20 mt-6 flex justify-end">
        <AnimatePresence mode="wait">
          <motion.div key={editing ? 'e' : 'v'} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }} className="card flex flex-wrap items-center gap-2 p-2 shadow-xl">
            {extra}
            {editing ? (
              <>
                <Button variant="ghost" icon={X} onClick={onCancel} disabled={saving}>{t('Annuler', 'Cancel')}</Button>
                <Button icon={Save} loading={saving} onClick={save}>{saveLabel ?? t('Enregistrer', 'Save')}</Button>
              </>
            ) : (
              canEdit && <Button icon={Pencil} onClick={onEdit}>{t('Modifier', 'Edit')}</Button>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

/** Saisie de mots-clés : Entrée ou virgule pour ajouter */
export function TagInput({ value, onChange, placeholder, suggestions }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string; suggestions?: string[] }) {
  const [draft, setDraft] = useState('');
  const add = (raw: string) => {
    const v = raw.trim();
    if (v && !value.includes(v)) onChange([...value, v]);
    setDraft('');
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      add(draft);
    } else if (e.key === 'Backspace' && !draft && value.length) onChange(value.slice(0, -1));
  };
  const free = (suggestions ?? []).filter((s) => !value.includes(s));
  return (
    <div>
      <div className="input flex min-h-[2.75rem] flex-wrap items-center gap-1.5 !py-1.5">
        {value.map((v) => (
          <span key={v} className="inline-flex items-center gap-1 rounded-full bg-primary/12 px-2.5 py-1 text-xs font-medium text-primary">
            {v}
            <button type="button" onClick={() => onChange(value.filter((x) => x !== v))} aria-label="×" className="rounded-full hover:bg-primary/20">
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        <input value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={onKey} onBlur={() => add(draft)} placeholder={value.length ? '' : placeholder} className="min-w-[8ch] flex-1 bg-transparent py-1 text-sm outline-none disabled:cursor-not-allowed" />
      </div>
      {free.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {free.map((s) => (
            <button key={s} type="button" onClick={() => add(s)} className="rounded-full border border-dashed border-line px-2.5 py-0.5 text-xs text-muted transition hover:border-primary hover:text-primary disabled:pointer-events-none">
              + {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Pastille de couleur / visuel carré à partir d'une image */
export function Thumb({ src, alt = '', className, round }: { src?: string | null; alt?: string; className?: string; round?: boolean }) {
  return (
    <span className={cx('inline-block shrink-0 overflow-hidden bg-soft', round ? 'rounded-full' : 'rounded-2xl', className ?? 'h-12 w-12')}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src ? <img src={src} alt={alt} className="h-full w-full object-cover" loading="lazy" /> : null}
    </span>
  );
}

/** Ligne libellé / valeur pour les fiches en lecture */
export function Info({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="truncate text-sm font-medium">{children || '—'}</dd>
    </div>
  );
}

/** Génère un tableau local modifiable sans muter l'original */
export const updateAt = <T,>(list: T[], index: number, patch: Partial<T>): T[] => list.map((x, i) => (i === index ? { ...x, ...patch } : x));
export const moveItem = <T,>(list: T[], from: number, to: number): T[] => {
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  const [it] = next.splice(from, 1);
  next.splice(to, 0, it);
  return next;
};
