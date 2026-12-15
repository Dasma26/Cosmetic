'use client';

import { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDown, ArrowUp, ChevronDown, Eye, EyeOff, Film, ImagePlus, Link2, Plus, Trash2, Upload, X } from 'lucide-react';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import type { Localized } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/form';
import { LocalizedInput } from '@/components/ui/localized-input';
import { MediaPicker } from '@/components/ui/media-picker';
import { useToast } from '@/components/ui/toast';
import { errorMessage } from '@/lib/api';
import { parseVideo } from '@/lib/video';
import { uploadVideo, VIDEO_ACCEPT, VIDEO_MAX_BYTES } from '@/lib/video-upload';
import { moveItem, updateAt } from './bits';

export type BlockType = 'hero' | 'benefits' | 'collection' | 'ritual' | 'services' | 'newsletter' | 'reassurance' | 'richText' | 'image' | 'gallery' | 'faq' | 'testimonials' | 'videos' | 'cta' | 'contact' | 'story';

export interface Block {
  id: string;
  type: BlockType;
  visible: boolean;
  data: Record<string, unknown>;
}

type Fld =
  | { key: string; kind: 'localized'; label: string; multi?: boolean }
  | { key: string; kind: 'text'; label: string; placeholder?: string }
  | { key: string; kind: 'number'; label: string; min?: number; max?: number }
  | { key: string; kind: 'select'; label: string; options: { value: string; label: string }[] }
  | { key: string; kind: 'cta'; label: string }
  | { key: string; kind: 'image'; label: string }
  | { key: string; kind: 'video'; label: string; hint?: string }
  | { key: string; kind: 'list'; label: string; itemLabel: string; fields: Fld[] };

const ICONS = ['drop', 'leaf', 'sparkles', 'diamond', 'heart', 'shield', 'truck', 'headset', 'star', 'gift', 'flower', 'sun', 'flask', 'scissors', 'graduation', 'compass'];
type T = (fr: string, en: string) => string;

export const blockMeta = (t: T): Record<BlockType, { label: string; hint: string; fields: Fld[] }> => {
  const iconField = (): Fld => ({ key: 'icon', kind: 'select', label: t('Icône', 'Icon'), options: ICONS.map((i) => ({ value: i, label: i })) });
  const videoField = (): Fld => ({ key: 'videoUrl', kind: 'video', label: t('Vidéo (bouton ▶ sur la photo)', 'Video (▶ button on the photo)'), hint: t('Téléversez une vidéo (MP4 conseillé) ou collez un lien YouTube / Vimeo.', 'Upload a video (MP4 recommended) or paste a YouTube / Vimeo link.') });
  const videoFormatField = (first: 'vertical' | 'horizontal' = 'vertical'): Fld => {
    const options = [
      { value: 'vertical', label: t('Vidéo verticale (filmée au téléphone, Reels)', 'Vertical video (phone, Reels)') },
      { value: 'horizontal', label: t('Vidéo horizontale (16:9)', 'Horizontal video (16:9)') },
    ];
    return { key: 'videoFormat', kind: 'select', label: t('Format de la vidéo', 'Video format'), options: first === 'vertical' ? options : [...options].reverse() };
  };
  return {
    hero: { label: t("Bandeau d'accueil", 'Hero'), hint: t('Titre, photo + vidéo, boutons produits et rendez-vous', 'Title, photo + video, shop and booking buttons'), fields: [{ key: 'title', kind: 'localized', label: t('Titre', 'Title') }, { key: 'tagline', kind: 'localized', label: t('Accroche', 'Tagline') }, { key: 'text', kind: 'localized', label: t('Texte (affiché sur tablette et ordinateur)', 'Text (tablet and desktop)'), multi: true }, { key: 'cta', kind: 'cta', label: t('Bouton', 'Button') }, { key: 'imageUrl', kind: 'image', label: t('Photo (couverture de la vidéo)', 'Photo (video cover)') }, videoField(), videoFormatField()] },
    benefits: { label: t('Bienfaits', 'Benefits'), hint: t('Bandeau compact : pastille icône, titre et phrase', 'Compact strip: icon badge, title and sentence'), fields: [{ key: 'items', kind: 'list', label: t('Éléments', 'Items'), itemLabel: t('Élément', 'Item'), fields: [iconField(), { key: 'title', kind: 'localized', label: t('Titre', 'Title') }, { key: 'text', kind: 'localized', label: t('Texte', 'Text'), multi: true }] }] },
    collection: { label: t('Collection de produits', 'Product collection'), hint: t('Produits mis en avant', 'Featured products'), fields: [{ key: 'title', kind: 'localized', label: t('Titre', 'Title') }, { key: 'source', kind: 'select', label: t('Source', 'Source'), options: [{ value: 'featured', label: t('Mis en avant', 'Featured') }, { value: 'newest', label: t('Nouveautés', 'Newest') }, { value: 'bestsellers', label: t('Meilleures ventes', 'Best sellers') }] }, { key: 'limit', kind: 'number', label: t('Nombre', 'Count'), min: 2, max: 12 }] },
    ritual: { label: t('Rituel', 'Ritual'), hint: t('Texte, photo + vidéo et bouton', 'Text, photo + video and button'), fields: [{ key: 'title', kind: 'localized', label: t('Titre', 'Title') }, { key: 'text', kind: 'localized', label: t('Texte', 'Text'), multi: true }, { key: 'cta', kind: 'cta', label: t('Bouton', 'Button') }, { key: 'highlights', kind: 'list', label: t('Points forts', 'Highlights'), itemLabel: t('Point', 'Item'), fields: [iconField(), { key: 'label', kind: 'localized', label: t('Libellé', 'Label') }] }, { key: 'imageUrl', kind: 'image', label: t('Photo (couverture de la vidéo)', 'Photo (video cover)') }, videoField(), videoFormatField('horizontal')] },
    services: { label: t('Prestations', 'Services'), hint: t('Présentation des rendez-vous', 'Appointments teaser'), fields: [{ key: 'title', kind: 'localized', label: t('Titre', 'Title') }, { key: 'cta', kind: 'cta', label: t('Bouton', 'Button') }] },
    newsletter: { label: 'Newsletter', hint: t("Formulaire d'inscription", 'Signup form'), fields: [{ key: 'title', kind: 'localized', label: t('Titre', 'Title') }, { key: 'text', kind: 'localized', label: t('Texte', 'Text'), multi: true }] },
    reassurance: { label: t('Réassurance', 'Reassurance'), hint: t('Pastilles de confiance', 'Trust badges'), fields: [{ key: 'items', kind: 'list', label: t('Pastilles', 'Badges'), itemLabel: t('Pastille', 'Badge'), fields: [iconField(), { key: 'label', kind: 'localized', label: t('Libellé', 'Label') }] }] },
    story: { label: t('Notre histoire', 'Our story'), hint: t('Récit en chapitres (frise), citation et bouton final', 'Chaptered story (timeline), quote and closing button'), fields: [{ key: 'eyebrow', kind: 'localized', label: t('Sur-titre', 'Eyebrow') }, { key: 'title', kind: 'localized', label: t('Titre', 'Title') }, { key: 'intro', kind: 'localized', label: t('Introduction', 'Introduction'), multi: true }, { key: 'facts', kind: 'list', label: t('Points forts (3 conseillés)', 'Highlights (3 recommended)'), itemLabel: t('Point', 'Item'), fields: [iconField(), { key: 'title', kind: 'localized', label: t('Titre', 'Title') }, { key: 'text', kind: 'localized', label: t('Texte', 'Text'), multi: true }] }, { key: 'chapters', kind: 'list', label: t('Chapitres', 'Chapters'), itemLabel: t('Chapitre', 'Chapter'), fields: [iconField(), { key: 'kicker', kind: 'localized', label: t('Étiquette (ex. « Le déclic »)', 'Label (e.g. “The spark”)') }, { key: 'title', kind: 'localized', label: t('Titre', 'Title') }, { key: 'text', kind: 'localized', label: t('Texte (sautez une ligne pour un nouveau paragraphe)', 'Text (leave a blank line for a new paragraph)'), multi: true }, { key: 'imageUrl', kind: 'image', label: t('Photo (facultative)', 'Photo (optional)') }] }, { key: 'quote', kind: 'localized', label: t('Citation', 'Quote'), multi: true }, { key: 'quoteAuthor', kind: 'localized', label: t('Signature de la citation', 'Quote signature') }, { key: 'closingTitle', kind: 'localized', label: t('Titre de conclusion', 'Closing title') }, { key: 'closingText', kind: 'localized', label: t('Texte de conclusion', 'Closing text'), multi: true }, { key: 'cta', kind: 'cta', label: t('Bouton principal', 'Main button') }, { key: 'cta2', kind: 'cta', label: t('Second bouton', 'Second button') }] },
    richText: { label: t('Texte libre', 'Rich text'), hint: t('Titre et paragraphes (HTML simple)', 'Title and paragraphs (simple HTML)'), fields: [{ key: 'title', kind: 'localized', label: t('Titre', 'Title') }, { key: 'html', kind: 'localized', label: t('Contenu (HTML : <p>, <strong>, <a>…)', 'Content (HTML: <p>, <strong>, <a>…)'), multi: true }] },
    image: { label: t('Image', 'Image'), hint: t('Une photo avec légende', 'A photo with caption'), fields: [{ key: 'imageUrl', kind: 'image', label: t('Photo', 'Photo') }, { key: 'caption', kind: 'localized', label: t('Légende', 'Caption') }] },
    gallery: { label: t('Galerie', 'Gallery'), hint: t('Réalisations (galerie du site)', 'Work gallery'), fields: [{ key: 'title', kind: 'localized', label: t('Titre', 'Title') }, { key: 'limit', kind: 'number', label: t('Nombre de photos', 'Photos'), min: 3, max: 24 }] },
    faq: { label: 'FAQ', hint: t('Questions fréquentes', 'Frequently asked questions'), fields: [{ key: 'title', kind: 'localized', label: t('Titre', 'Title') }, { key: 'category', kind: 'text', label: t('Catégorie (vide = toutes)', 'Category (empty = all)') }] },
    testimonials: { label: t('Témoignages', 'Testimonials'), hint: t('Avis mis en scène', 'Hand-picked quotes'), fields: [{ key: 'title', kind: 'localized', label: t('Titre', 'Title') }, { key: 'items', kind: 'list', label: t('Témoignages', 'Testimonials'), itemLabel: t('Témoignage', 'Quote'), fields: [{ key: 'name', kind: 'text', label: t('Prénom', 'Name') }, { key: 'text', kind: 'localized', label: t('Texte', 'Text'), multi: true }] }] },
    videos: { label: t('Vidéos courtes', 'Short videos'), hint: t('Présentez votre travail en vidéo', 'Showcase your work in video'), fields: [{ key: 'title', kind: 'localized', label: t('Titre', 'Title') }, { key: 'text', kind: 'localized', label: t('Texte', 'Text'), multi: true }, { key: 'items', kind: 'list', label: t('Vidéos', 'Videos'), itemLabel: t('Vidéo', 'Video'), fields: [{ key: 'url', kind: 'text', label: t('Lien de la vidéo', 'Video link'), placeholder: 'https://www.youtube.com/shorts/… · vimeo.com/… · https://…/video.mp4' }, { key: 'title', kind: 'localized', label: t('Titre', 'Title') }, { key: 'caption', kind: 'localized', label: t('Légende', 'Caption') }, { key: 'format', kind: 'select', label: t('Format', 'Format'), options: [{ value: 'vertical', label: t('Vertical (Reels, Shorts, TikTok)', 'Vertical (Reels, Shorts, TikTok)') }, { value: 'horizontal', label: t('Horizontal (16:9)', 'Horizontal (16:9)') }] }, { key: 'posterUrl', kind: 'image', label: t('Image de couverture (facultatif)', 'Cover image (optional)') }] }] },
    cta: { label: t("Appel à l'action", 'Call to action'), hint: t('Bandeau avec bouton', 'Banner with button'), fields: [{ key: 'title', kind: 'localized', label: t('Titre', 'Title') }, { key: 'text', kind: 'localized', label: t('Texte', 'Text'), multi: true }, { key: 'cta', kind: 'cta', label: t('Bouton', 'Button') }] },
    contact: { label: t('Contact', 'Contact'), hint: t('Formulaire de contact', 'Contact form'), fields: [{ key: 'title', kind: 'localized', label: t('Titre', 'Title') }, { key: 'text', kind: 'localized', label: t('Texte', 'Text'), multi: true }] },
  };
};

const BLOCK_ORDER: BlockType[] = ['hero', 'benefits', 'collection', 'ritual', 'services', 'gallery', 'testimonials', 'videos', 'faq', 'richText', 'image', 'cta', 'reassurance', 'newsletter', 'contact', 'story'];
const uid = () => `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const newBlock = (type: BlockType): Block => ({ id: uid(), type, visible: true, data: type === 'collection' ? { source: 'featured', limit: 6 } : type === 'gallery' ? { limit: 8 } : {} });

/** Vidéo d'un bloc : envoi depuis le téléphone ou l'ordinateur (barre de progression) ou lien YouTube / Vimeo */
function VideoField({ label, hint, value, onChange }: { label: string; hint?: string; value: string; onChange: (v: string | null) => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [link, setLink] = useState(false);
  const video = parseVideo(value);
  const busy = progress !== null;

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setProgress(0);
    try {
      const res = await uploadVideo(file, setProgress);
      onChange(res.url);
      toast.success(t('Vidéo envoyée. Pensez à enregistrer la page.', 'Video uploaded. Remember to save the page.'));
    } catch (e) {
      toast.error(errorMessage(e, t("L'envoi de la vidéo a échoué", 'Video upload failed')));
    } finally {
      setProgress(null);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <div>
      <span className="label">{label}</span>
      <div className="flex flex-wrap items-center gap-3">
        <span className="relative grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-2xl bg-soft text-muted">
          {video?.kind === 'file' ? (
            <video src={`${video.src}#t=0.5`} muted playsInline preload="metadata" className="h-full w-full object-cover" />
          ) : video?.thumb ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={video.thumb} alt="" className="h-full w-full object-cover" />
          ) : (
            <Film className="h-6 w-6" />
          )}
          {busy && (
            <span className="absolute inset-0 grid place-items-center bg-black/55 text-xs font-semibold text-white">{progress} %</span>
          )}
        </span>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" icon={Upload} loading={busy} onClick={() => input.current?.click()}>
            {busy ? t('Envoi…', 'Uploading…') : value ? t('Remplacer', 'Replace') : t('Téléverser', 'Upload')}
          </Button>
          <Button variant="ghost" size="sm" icon={Link2} disabled={busy} onClick={() => setLink((l) => !l)}>{t('Lien', 'Link')}</Button>
          {!!value && !busy && <Button variant="ghost" size="sm" onClick={() => onChange(null)}>{t('Retirer', 'Remove')}</Button>}
        </div>
        <input ref={input} type="file" accept={VIDEO_ACCEPT} className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
      </div>
      {busy && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-soft" role="progressbar" aria-valuenow={progress ?? 0} aria-valuemin={0} aria-valuemax={100}>
          <motion.div className="h-full rounded-full bg-primary" animate={{ width: `${progress}%` }} transition={{ ease: 'easeOut' }} />
        </div>
      )}
      <AnimatePresence initial={false}>
        {link && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="pt-3">
              <Input value={value} onChange={(e) => onChange(e.target.value.trim() || null)} placeholder="https://www.youtube.com/shorts/… · vimeo.com/… · https://…/video.mp4" />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {!!value && !video && <p className="mt-2 text-xs text-bad">{t('Ce lien n’est pas reconnu comme une vidéo (YouTube, Vimeo, MP4 ou WebM en https).', 'This link is not a recognised video (YouTube, Vimeo, MP4 or WebM over https).')}</p>}
      <p className="mt-2 text-xs text-muted">{hint} {t(`Max ${VIDEO_MAX_BYTES / 1024 / 1024} Mo.`, `Max ${VIDEO_MAX_BYTES / 1024 / 1024} MB.`)}</p>
    </div>
  );
}

function FieldEditor({ field, value, onChange }: { field: Fld; value: unknown; onChange: (v: unknown) => void }) {
  const { t } = useI18n();
  const [media, setMedia] = useState(false);
  switch (field.kind) {
    case 'localized':
      return <LocalizedInput label={field.label} multiline={field.multi} rows={field.multi ? 4 : undefined} value={(value as Localized) ?? {}} onChange={onChange} />;
    case 'text':
      return <Field label={field.label}><Input value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value)} placeholder={field.placeholder} /></Field>;
    case 'number':
      return <Field label={field.label}><Input type="number" min={field.min} max={field.max} value={(value as number) ?? ''} onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} /></Field>;
    case 'select':
      return <Field label={field.label}><Select value={(value as string) ?? field.options[0]?.value} onChange={(e) => onChange(e.target.value)}>{field.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></Field>;
    case 'cta': {
      const v = (value as { label?: Localized; href?: string }) ?? {};
      return (
        <div className="space-y-3 rounded-2xl border border-line p-3">
          <LocalizedInput label={`${field.label} — ${t('texte', 'label')}`} value={v.label ?? {}} onChange={(l) => onChange({ ...v, label: l })} />
          <Field label={t('Lien', 'Link')} hint={t('Ex. : /boutique, /rendez-vous ou https://…', 'E.g. /boutique, /rendez-vous or https://…')}><Input value={v.href ?? ''} onChange={(e) => onChange({ ...v, href: e.target.value })} /></Field>
        </div>
      );
    }
    case 'image':
      return (
        <div>
          <span className="label">{field.label}</span>
          <div className="flex items-center gap-3">
            <span className="h-20 w-20 overflow-hidden rounded-2xl bg-soft">{/* eslint-disable-next-line @next/next/no-img-element */}{typeof value === 'string' && value ? <img src={value} alt="" className="h-full w-full object-cover" /> : null}</span>
            <Button variant="outline" size="sm" icon={ImagePlus} onClick={() => setMedia(true)}>{value ? t('Changer', 'Change') : t('Choisir', 'Choose')}</Button>
            {!!value && <Button variant="ghost" size="sm" onClick={() => onChange(null)}>{t('Retirer', 'Remove')}</Button>}
          </div>
          <MediaPicker open={media} onClose={() => setMedia(false)} onSelect={(m) => m[0] && onChange(m[0].url)} />
        </div>
      );
    case 'video':
      return <VideoField label={field.label} hint={field.hint} value={typeof value === 'string' ? value : ''} onChange={onChange} />;
    case 'list': {
      const list = (Array.isArray(value) ? value : []) as Record<string, unknown>[];
      return (
        <div>
          <div className="mb-2 flex items-center justify-between"><span className="label !mb-0">{field.label}</span><Button size="sm" variant="outline" icon={Plus} onClick={() => onChange([...list, {}])}>{t('Ajouter', 'Add')}</Button></div>
          <div className="space-y-3">
            {list.map((item, i) => (
              <div key={i} className="rounded-2xl border border-line p-3">
                <div className="mb-2 flex items-center justify-between text-xs font-semibold uppercase text-muted">
                  <span>{field.itemLabel} {i + 1}</span>
                  <span className="flex"><Button size="icon" variant="ghost" icon={ArrowUp} aria-label="↑" disabled={i === 0} onClick={() => onChange(moveItem(list, i, i - 1))} /><Button size="icon" variant="ghost" icon={ArrowDown} aria-label="↓" disabled={i === list.length - 1} onClick={() => onChange(moveItem(list, i, i + 1))} /><Button size="icon" variant="ghost" icon={X} className="text-bad" aria-label={t('Retirer', 'Remove')} onClick={() => onChange(list.filter((_, idx) => idx !== i))} /></span>
                </div>
                <div className="space-y-3">{field.fields.map((f) => <FieldEditor key={f.key} field={f} value={item[f.key]} onChange={(v) => onChange(updateAt(list, i, { [f.key]: v }))} />)}</div>
              </div>
            ))}
          </div>
        </div>
      );
    }
  }
}

/** Constructeur de page : blocs réordonnables, masquables, modifiables */
export function BlockBuilder({ blocks, onChange }: { blocks: Block[]; onChange: (b: Block[]) => void }) {
  const { t } = useI18n();
  const meta = blockMeta(t);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  return (
    <div className="space-y-3">
      {blocks.length === 0 && <p className="rounded-2xl border border-dashed border-line p-6 text-center text-sm text-muted">{t('Page vide. Ajoutez votre premier bloc.', 'Empty page. Add your first block.')}</p>}
      {blocks.map((b, i) => {
        const m = meta[b.type];
        const isOpen = open === b.id;
        return (
          <motion.div layout key={b.id} className={cx('card overflow-hidden', !b.visible && 'opacity-60')}>
            <div className="flex items-center gap-2 p-3">
              <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => setOpen(isOpen ? null : b.id)}>
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary/12 text-sm font-bold text-primary">{i + 1}</span>
                <span className="min-w-0"><span className="block truncate font-medium">{m?.label ?? b.type}</span><span className="block truncate text-xs text-muted">{m?.hint}</span></span>
                <ChevronDown className={cx('ml-auto h-4 w-4 shrink-0 text-muted transition', isOpen && 'rotate-180')} />
              </button>
              <Button size="icon" variant="ghost" icon={b.visible ? Eye : EyeOff} aria-label={t('Afficher / masquer', 'Show / hide')} onClick={() => onChange(updateAt(blocks, i, { visible: !b.visible }))} />
              <Button size="icon" variant="ghost" icon={ArrowUp} aria-label="↑" disabled={i === 0} onClick={() => onChange(moveItem(blocks, i, i - 1))} />
              <Button size="icon" variant="ghost" icon={ArrowDown} aria-label="↓" disabled={i === blocks.length - 1} onClick={() => onChange(moveItem(blocks, i, i + 1))} />
              <Button size="icon" variant="ghost" icon={Trash2} className="text-bad" aria-label={t('Supprimer', 'Delete')} onClick={() => onChange(blocks.filter((_, idx) => idx !== i))} />
            </div>
            <AnimatePresence initial={false}>
              {isOpen && m && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                  <div className="space-y-4 border-t border-line p-4">
                    {m.fields.map((f) => <FieldEditor key={f.key} field={f} value={b.data[f.key]} onChange={(v) => onChange(updateAt(blocks, i, { data: { ...b.data, [f.key]: v } }))} />)}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        );
      })}
      <div>
        <Button variant="outline" icon={Plus} onClick={() => setAdding((a) => !a)}>{t('Ajouter un bloc', 'Add a block')}</Button>
        <AnimatePresence>
          {adding && (
            <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {BLOCK_ORDER.map((type) => (
                <button key={type} type="button" onClick={() => { const nb = newBlock(type); onChange([...blocks, nb]); setOpen(nb.id); setAdding(false); }} className="card card-hover p-3 text-left">
                  <span className="block font-medium">{meta[type].label}</span><span className="block text-xs text-muted">{meta[type].hint}</span>
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
