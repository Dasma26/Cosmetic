'use client';

import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ImagePlus, UploadCloud } from 'lucide-react';
import { api, qs } from '@/lib/api';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import type { MediaImage, Paged } from '@/lib/types';
import { Button } from './button';
import { EmptyState, Skeleton } from './feedback';
import { SearchInput } from './layout-bits';
import { Modal } from './overlay';
import { useToast } from './toast';
import { useDebounce } from '@/lib/hooks';

interface Props {
  open: boolean;
  onClose: () => void;
  onSelect: (media: MediaImage[]) => void;
  multiple?: boolean;
  folder?: string;
}

/** Sélecteur d'images de la médiathèque, avec envoi direct */
export function MediaPicker({ open, onClose, onSelect, multiple, folder }: Props) {
  const { t } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<MediaImage[]>([]);
  const debounced = useDebounce(search, 300);

  const { data, isLoading } = useQuery({
    queryKey: ['media-picker', folder, debounced],
    queryFn: () => api.get<Paged<MediaImage>>(`/admin/media${qs({ folder, q: debounced, pageSize: 60 })}`),
    enabled: open,
  });

  const upload = useMutation({
    mutationFn: async (files: FileList) => {
      const form = new FormData();
      Array.from(files).forEach((f) => form.append('files', f));
      if (folder) form.append('folder', folder);
      return api.upload<MediaImage[]>('/admin/media', form);
    },
    onSuccess: (items) => {
      qc.invalidateQueries({ queryKey: ['media-picker'] });
      qc.invalidateQueries({ queryKey: ['media'] });
      toast.success(t(`${items.length} photo(s) ajoutée(s)`, `${items.length} photo(s) added`));
      if (!multiple && items[0]) setSelected([items[0]]);
    },
    onError: (e) => toast.error(e),
  });

  const toggle = (m: MediaImage) => {
    if (!multiple) return setSelected([m]);
    setSelected((s) => (s.some((x) => x.id === m.id) ? s.filter((x) => x.id !== m.id) : [...s, m]));
  };

  const confirm = () => {
    onSelect(selected);
    setSelected([]);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title={t('Médiathèque', 'Media library')}
      description={t('Choisissez une photo ou envoyez-en de nouvelles.', 'Pick a photo or upload new ones.')}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {t('Annuler', 'Cancel')}
          </Button>
          <Button icon={Check} disabled={!selected.length} onClick={confirm}>
            {t('Utiliser', 'Use')} {selected.length > 0 && `(${selected.length})`}
          </Button>
        </>
      }
    >
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchInput className="min-w-0 flex-1" value={search} onChange={setSearch} />
        <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => e.target.files?.length && upload.mutate(e.target.files)} />
        <Button icon={UploadCloud} loading={upload.isPending} onClick={() => fileRef.current?.click()}>
          {t('Envoyer', 'Upload')}
        </Button>
      </div>
      {isLoading ? (
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5">
          {Array.from({ length: 10 }).map((_, i) => (
            <Skeleton key={i} className="aspect-square" />
          ))}
        </div>
      ) : !data?.items.length ? (
        <EmptyState icon={ImagePlus} title={t('Aucune photo', 'No photos')} text={t('Envoyez vos premières photos.', 'Upload your first photos.')} />
      ) : (
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5">
          {data.items.map((m) => {
            const on = selected.some((x) => x.id === m.id);
            return (
              <button key={m.id} type="button" onClick={() => toggle(m)} className={cx('group relative aspect-square overflow-hidden rounded-2xl border-2 bg-soft transition', on ? 'border-primary' : 'border-transparent hover:border-primary/40')}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {m.thumbUrl || m.url ? <img src={(m.thumbUrl ?? m.url)!} alt="" className="h-full w-full object-cover transition group-hover:scale-105" loading="lazy" /> : <span className="grid h-full place-items-center text-xs text-muted">{t('Traitement…', 'Processing…')}</span>}
                {on && (
                  <span className="absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full bg-primary text-on-primary">
                    <Check className="h-4 w-4" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </Modal>
  );
}
