'use client';

import { useEffect, useRef, useState, type DragEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, DatabaseZap, Eraser, FlipHorizontal, FolderOpen, ImageIcon, RotateCw, Sparkles, Trash2, UploadCloud, Wand2 } from 'lucide-react';
import { api, errorMessage, qs } from '@/lib/api';
import { cx } from '@/lib/format';
import { useDebounce } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import type { Localized, MediaImage, Paged } from '@/lib/types';
import { FRAMES, frameClass, frameLabel } from '@/components/admin/frames';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/feedback';
import { Field, Input, Select, Switch } from '@/components/ui/form';
import { PageHeader, Pagination, SearchInput } from '@/components/ui/layout-bits';
import { LocalizedInput } from '@/components/ui/localized-input';
import { Drawer, useConfirm } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';

type Item = MediaImage & { missingAlt?: string[]; folder?: string };
interface Detail extends Item {
  originalName: string;
  folder: string;
  sizeBytes: number;
  edits: Partial<Edits> | null;
  usages: { type: string; id: string; name: Localized | string; slug?: string }[];
}
interface Edits {
  ratio: string;
  rotate: number;
  flip: boolean;
  brightness: number;
  contrast: number;
  saturation: number;
  filter: string;
  background: string;
  watermark: boolean;
}
const FILTERS = ['none', 'warm', 'rose', 'soft', 'mono', 'vivid'] as const;
const RATIOS = ['', '1:1', '4:5', '3:4', '16:9', '9:16'];

interface StorageStatus { driver: string; bucket: string | null; endpoint: string | null; publicUrl: string; ok: boolean; error: string | null }

/** Test du stockage des photos (R2 / S3) : dit précisément ce qui bloque l'envoi */
function StorageCheck({ auto }: { auto: number }) {
  const { t } = useI18n();
  const [res, setRes] = useState<StorageStatus | null>(null);
  const run = useMutation({ mutationFn: () => api.get<StorageStatus>('/admin/media/diagnostic'), onSuccess: setRes, onError: (e) => setRes({ driver: '?', bucket: null, endpoint: null, publicUrl: '', ok: false, error: errorMessage(e) }) });
  useEffect(() => { if (auto > 0) run.mutate(); }, [auto]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="mb-5">
      <button type="button" onClick={() => run.mutate()} disabled={run.isPending} className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-sm text-muted transition hover:border-primary hover:text-primary">
        <DatabaseZap className={cx('h-4 w-4', run.isPending && 'animate-pulse')} />{run.isPending ? t('Test en cours…', 'Testing…') : t('Tester le stockage des photos', 'Test photo storage')}
      </button>
      {res && (
        <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className={cx('card-soft mt-3 flex items-start gap-3 p-4 text-sm', res.ok ? 'border-ok/50' : 'border-bad/50')}>
          {res.ok ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-ok" /> : <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-bad" />}
          <div className="min-w-0">
            <p className="font-medium">{res.ok ? t('Le stockage fonctionne : écriture, lecture et suppression réussies.', 'Storage works: write, read and delete succeeded.') : res.error}</p>
            <p className="mt-1 break-all text-xs text-muted">
              {res.driver === 'local'
                ? t('Mode : disque du serveur (STORAGE_DRIVER=local). Sur Render, ces fichiers disparaissent à chaque redémarrage : passez à STORAGE_DRIVER=s3.', 'Mode: server disk (STORAGE_DRIVER=local). On Render these files vanish on restart: switch to STORAGE_DRIVER=s3.')
                : `${res.driver} · ${res.bucket ?? '—'} · ${res.endpoint ?? '—'}`}
            </p>
          </div>
        </motion.div>
      )}
    </div>
  );
}

export default function MediaPage() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [folder, setFolder] = useState('');
  const [search, setSearch] = useState('');
  const [missing, setMissing] = useState(false);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const [failures, setFailures] = useState(0);
  const [batch, setBatch] = useState<{ done: number; total: number } | null>(null);
  const q = useDebounce(search);

  const params = { folder: folder || undefined, q: q || undefined, missingAlt: missing || undefined, page, pageSize: 40 };
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['media', params], queryFn: () => api.get<Paged<Item>>(`/admin/media${qs(params)}`), placeholderData: (p) => p });
  const folders = useQuery({ queryKey: ['media', 'folders'], queryFn: () => api.get<{ folder: string; count: number }[]>('/admin/media/folders') });

  const upload = useMutation({
    mutationFn: async (files: File[]) => {
      const form = new FormData();
      files.forEach((f) => form.append('files', f));
      if (folder) form.append('folder', folder);
      return api.upload<Item[]>('/admin/media', form, { onProgress: (done, total) => setBatch({ done, total }) });
    },
    onSuccess: (items) => { toast.success(t(`${items.length} photo(s) ajoutée(s)`, `${items.length} photo(s) added`)); qc.invalidateQueries({ queryKey: ['media'] }); },
    onSettled: () => setBatch(null),
    onError: (e) => { toast.error(errorMessage(e)); setFailures((n) => n + 1); },
  });
  const pick = (files: FileList | File[] | null) => {
    const list = Array.from(files ?? []).filter((f) => f.type.startsWith('image/'));
    if (list.length) upload.mutate(list);
  };
  const onDrop = (e: DragEvent) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files); };

  return (
    <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={(e) => { if (e.currentTarget === e.target) setDrag(false); }} onDrop={onDrop}>
      <PageHeader
        title={t('Studio photo', 'Photo studio')}
        description={t('Toutes vos images : cadres, recadrage, filtres, détourage et textes alternatifs.', 'All your images: frames, crop, filters, background removal and alt texts.')}
        actions={<Button icon={UploadCloud} loading={upload.isPending} onClick={() => fileRef.current?.click()}>{upload.isPending ? (batch ? t(`Envoi ${Math.min(batch.done + 1, batch.total)}/${batch.total}…`, `Uploading ${Math.min(batch.done + 1, batch.total)}/${batch.total}…`) : t('Envoi en cours…', 'Uploading…')) : t('Envoyer des photos', 'Upload photos')}</Button>}
      />
      <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { pick(e.target.files); e.target.value = ''; }} />
      <StorageCheck auto={failures} />

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <SearchInput className="w-full sm:max-w-xs" value={search} onChange={(v) => { setSearch(v); setPage(1); }} />
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <FolderChip active={!folder} onClick={() => { setFolder(''); setPage(1); }} label={t('Tout', 'All')} />
          {(folders.data ?? []).map((f) => <FolderChip key={f.folder} active={folder === f.folder} onClick={() => { setFolder(f.folder); setPage(1); }} label={`${f.folder} · ${f.count}`} />)}
        </div>
        <button type="button" onClick={() => { setMissing((m) => !m); setPage(1); }} className={cx('inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition', missing ? 'border-warn bg-warn/14 text-warn' : 'border-line text-muted hover:border-warn')}>
          <AlertCircle className="h-4 w-4" />{t('Sans texte alternatif', 'Missing alt text')}
        </button>
      </div>

      {isError ? <ErrorState onRetry={() => refetch()} /> : isLoading ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6">{Array.from({ length: 12 }).map((_, i) => <Skeleton key={i} className="aspect-square" />)}</div>
      ) : !data?.items.length ? (
        <button type="button" onClick={() => fileRef.current?.click()} className="card-soft flex w-full flex-col items-center gap-2 border-2 !border-dashed p-12 text-center transition hover:border-primary">
          <UploadCloud className="h-10 w-10 text-primary" />
          <span className="font-semibold">{t('Déposez vos photos ici', 'Drop your photos here')}</span>
          <span className="text-sm text-muted">{t('ou cliquez pour parcourir (JPG, PNG, WebP, HEIC)', 'or click to browse (JPG, PNG, WebP, HEIC)')}</span>
        </button>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6">
            {data.items.map((m, i) => (
              <motion.button key={m.id} type="button" onClick={() => setOpen(m.id)} initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: Math.min(i, 14) * 0.02 }} className="group card card-hover relative aspect-square overflow-hidden p-2 text-left">
                <span className={cx('block h-full w-full overflow-hidden bg-soft', frameClass(m.frame))}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {m.thumbUrl || m.url ? <img src={m.thumbUrl ?? m.url!} alt="" loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-105" style={{ objectPosition: `${m.focal.x * 100}% ${m.focal.y * 100}%` }} /> : <ImageIcon className="m-auto h-full w-8 text-muted" />}
                </span>
                {m.status && m.status !== 'READY' && <span className="absolute left-3 top-3 rounded-full bg-ink/70 px-2 py-0.5 text-[10px] text-canvas">{t('Traitement…', 'Processing…')}</span>}
                {!!m.missingAlt?.length && <span className="absolute right-3 top-3 grid h-6 w-6 place-items-center rounded-full bg-warn text-white" title={t('Texte alternatif manquant', 'Alt text missing')}><AlertCircle className="h-4 w-4" /></span>}
              </motion.button>
            ))}
          </div>
          <Pagination page={data.page} pageCount={data.pageCount} total={data.total} onPage={setPage} />
        </>
      )}

      {drag && (
        <div className="pointer-events-none fixed inset-0 z-[95] grid place-items-center bg-primary/15 backdrop-blur-sm">
          <div className="card flex flex-col items-center gap-2 border-2 !border-dashed !border-primary p-12"><UploadCloud className="h-12 w-12 text-primary" /><p className="text-lg font-semibold">{t('Relâchez pour envoyer', 'Release to upload')}</p></div>
        </div>
      )}

      <MediaDrawer id={open} onClose={() => setOpen(null)} />
    </div>
  );
}

function FolderChip({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button type="button" onClick={onClick} className={cx('inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition', active ? 'border-primary bg-primary/12 text-primary' : 'border-line text-muted hover:border-primary/50')}>
      <FolderOpen className="h-4 w-4" />{label}
    </button>
  );
}

const DEFAULTS: Edits = { ratio: '', rotate: 0, flip: false, brightness: 1, contrast: 1, saturation: 1, filter: 'none', background: '', watermark: false };

function MediaDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { t, L } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const { data, isLoading } = useQuery({ queryKey: ['media', 'one', id], queryFn: () => api.get<Detail>(`/admin/media/${id}`), enabled: !!id });
  const [alt, setAlt] = useState<Localized | null>(null);
  const [frame, setFrame] = useState<string | null>(null);
  const [folderName, setFolderName] = useState<string | null>(null);
  const [edits, setEdits] = useState<Partial<Edits> | null>(null);
  const [focal, setFocal] = useState<{ x: number; y: number } | null>(null);
  const [bg, setBg] = useState('#FFFFFF');

  const reset = () => { setAlt(null); setFrame(null); setFolderName(null); setEdits(null); setFocal(null); };
  const close = () => { reset(); onClose(); };
  const done = () => { qc.invalidateQueries({ queryKey: ['media'] }); };

  const cur: Edits = { ...DEFAULTS, ...(data?.edits ?? {}), ...(edits ?? {}) };
  const curFrame = frame ?? data?.frame ?? 'ROUNDED';
  const curFocal = focal ?? data?.focal ?? { x: 0.5, y: 0.5 };
  const dirty = alt !== null || frame !== null || folderName !== null || edits !== null || focal !== null;
  const setE = (patch: Partial<Edits>) => setEdits({ ...(edits ?? {}), ...patch });

  const save = useMutation({
    mutationFn: async () => {
      if (alt !== null || frame !== null || folderName !== null) await api.patch(`/admin/media/${id}`, { ...(alt !== null ? { alt } : {}), ...(frame !== null ? { frame } : {}), ...(folderName !== null ? { folder: folderName } : {}) });
      if (edits !== null || focal !== null) {
        const body: Record<string, unknown> = { ...(edits ?? {}), ...(focal ? { focal } : {}) };
        if (!body.ratio) delete body.ratio;
        if (!body.background) delete body.background;
        await api.patch(`/admin/media/${id}/edits`, body);
      }
    },
    onSuccess: () => { toast.success(t('Photo enregistrée', 'Photo saved')); done(); qc.invalidateQueries({ queryKey: ['media', 'one', id] }); reset(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const action = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => { toast.success(t('Photo retouchée', 'Photo updated')); done(); qc.invalidateQueries({ queryKey: ['media', 'one', id] }); reset(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const del = async (force: boolean) => {
    try { await api.del(`/admin/media/${id}${qs({ force: force || undefined })}`); toast.success(t('Photo supprimée', 'Photo deleted')); done(); close(); } catch (e) { toast.error(errorMessage(e)); }
  };

  const css = `brightness(${cur.brightness}) contrast(${cur.contrast}) saturate(${cur.filter === 'mono' ? 0 : cur.saturation})${cur.filter === 'warm' ? ' sepia(.25)' : cur.filter === 'rose' ? ' sepia(.2) hue-rotate(-20deg)' : cur.filter === 'soft' ? ' blur(.4px) brightness(1.05)' : cur.filter === 'vivid' ? ' saturate(1.35)' : ''}`;

  return (
    <Drawer open={!!id} onClose={close} width="max-w-2xl" title={data?.originalName ?? t('Photo', 'Photo')} description={data ? `${data.width}×${data.height} · ${(data.sizeBytes / 1024).toFixed(0)} Ko` : undefined}
      footer={<><Button variant="ghost" icon={Trash2} className="mr-auto text-bad" onClick={async () => { const used = !!data?.usages.length; if (await confirm({ title: used ? t('Cette photo est utilisée', 'This photo is in use') : t('Supprimer cette photo ?', 'Delete this photo?'), message: used ? t('Elle disparaîtra des fiches qui l’utilisent. Supprimer quand même ?', 'It will disappear from the items using it. Delete anyway?') : undefined, danger: true })) del(used); }}>{t('Supprimer', 'Delete')}</Button><Button variant="outline" onClick={close}>{t('Fermer', 'Close')}</Button><Button loading={save.isPending} disabled={!dirty} onClick={() => save.mutate()}>{t('Enregistrer', 'Save')}</Button></>}>
      {isLoading || !data ? <Skeleton className="aspect-square" /> : (
        <div className="space-y-6">
          <div>
            <div className="relative mx-auto aspect-square max-w-sm p-3">
              <div className={cx('relative h-full w-full cursor-crosshair overflow-hidden bg-soft', frameClass(curFrame))}
                onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setFocal({ x: Math.round(((e.clientX - r.left) / r.width) * 100) / 100, y: Math.round(((e.clientY - r.top) / r.height) * 100) / 100 }); }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {(data.url ?? data.thumbUrl) && <img src={(data.url ?? data.thumbUrl)!} alt="" className="h-full w-full object-cover" style={{ filter: css, transform: `rotate(${cur.rotate}deg) scaleX(${cur.flip ? -1 : 1})`, objectPosition: `${curFocal.x * 100}% ${curFocal.y * 100}%` }} />}
                <span className="pointer-events-none absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_2px_rgba(0,0,0,.35)]" style={{ left: `${curFocal.x * 100}%`, top: `${curFocal.y * 100}%` }} />
              </div>
            </div>
            <p className="mt-1 text-center text-xs text-muted">{t('Touchez la photo pour placer le point focal (le sujet restera visible au recadrage).', 'Tap the photo to set the focal point (the subject stays in view when cropped).')}</p>
          </div>

          <LocalizedInput label={t('Texte alternatif (accessibilité et SEO)', 'Alt text (accessibility and SEO)')} value={alt ?? data.alt ?? {}} onChange={setAlt} placeholder={t('Décrivez la photo en une phrase', 'Describe the photo in a sentence')} />

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('Cadre', 'Frame')}>
              <Select value={curFrame} onChange={(e) => setFrame(e.target.value)}>{FRAMES.map((f) => <option key={f} value={f}>{frameLabel(f, t)}</option>)}</Select>
            </Field>
            <Field label={t('Dossier', 'Folder')}><Input value={folderName ?? data.folder} onChange={(e) => setFolderName(e.target.value)} /></Field>
          </div>

          <div className="card-soft space-y-4 p-4">
            <p className="flex items-center gap-2 font-semibold"><Wand2 className="h-4 w-4 text-primary" />{t('Retouches', 'Adjustments')}</p>
            <div className="flex flex-wrap gap-2">
              {FILTERS.map((f) => <button key={f} type="button" onClick={() => setE({ filter: f })} className={cx('rounded-full border px-3 py-1 text-xs font-medium capitalize transition', cur.filter === f ? 'border-primary bg-primary text-on-primary' : 'border-line hover:border-primary/50')}>{f === 'none' ? t('Aucun', 'None') : f}</button>)}
            </div>
            <Slider label={t('Luminosité', 'Brightness')} min={0.5} max={1.5} value={cur.brightness} onChange={(v) => setE({ brightness: v })} />
            <Slider label={t('Contraste', 'Contrast')} min={0.5} max={1.5} value={cur.contrast} onChange={(v) => setE({ contrast: v })} />
            <Slider label={t('Saturation', 'Saturation')} min={0} max={2} value={cur.saturation} onChange={(v) => setE({ saturation: v })} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('Format de recadrage', 'Crop ratio')}><Select value={cur.ratio} onChange={(e) => setE({ ratio: e.target.value })}>{RATIOS.map((r) => <option key={r} value={r}>{r || t('Libre', 'Free')}</option>)}</Select></Field>
              <div className="flex items-end gap-2">
                <Button variant="outline" icon={RotateCw} onClick={() => setE({ rotate: (cur.rotate + 90) % 360 })}>90°</Button>
                <Button variant={cur.flip ? 'primary' : 'outline'} icon={FlipHorizontal} onClick={() => setE({ flip: !cur.flip })}>{t('Miroir', 'Flip')}</Button>
              </div>
            </div>
            <Switch checked={cur.watermark} onChange={(v) => setE({ watermark: v })} label={t('Ajouter le filigrane de la marque', 'Add the brand watermark')} />
            <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
              <input type="color" value={bg} onChange={(e) => setBg(e.target.value.toUpperCase())} className="h-10 w-12 cursor-pointer rounded-xl border border-line bg-transparent" aria-label={t('Couleur de fond', 'Background colour')} />
              <Button variant="outline" icon={Eraser} loading={action.isPending} onClick={() => action.mutate(() => api.post(`/admin/media/${id}/remove-background`, { background: bg }))}>{t('Détourer et fond uni', 'Remove background')}</Button>
              <Button variant="ghost" icon={Sparkles} onClick={() => action.mutate(() => api.post(`/admin/media/${id}/remove-background`, {}))}>{t('Fond transparent', 'Transparent')}</Button>
              <Button variant="ghost" className="ml-auto" onClick={() => action.mutate(() => api.post(`/admin/media/${id}/reset`))}>{t('Revenir à l’original', 'Reset to original')}</Button>
            </div>
          </div>

          {!!data.usages.length && (
            <div>
              <p className="label">{t('Utilisée dans', 'Used in')}</p>
              <ul className="flex flex-wrap gap-2">{data.usages.map((u) => <li key={`${u.type}${u.id}`} className="rounded-full bg-soft px-3 py-1 text-xs">{u.type} · {typeof u.name === 'string' ? u.name : L(u.name)}</li>)}</ul>
            </div>
          )}
        </div>
      )}
    </Drawer>
  );
}

function Slider({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <label className="block">
      <span className="mb-1 flex justify-between text-xs text-muted"><span>{label}</span><span>{Math.round(value * 100)}%</span></span>
      <input type="range" min={min} max={max} step={0.05} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[var(--c-primary)]" />
    </label>
  );
}
