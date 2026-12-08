import { api } from '@/lib/api';

/** Mêmes limites que l'API (backend/src/modules/media/video-upload.service.ts) */
export const VIDEO_MAX_BYTES = 100 * 1024 * 1024;
const CHUNK_BYTES = 4 * 1024 * 1024;
const ACCEPTED: Record<string, string> = { mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime' };
export const VIDEO_ACCEPT = 'video/mp4,video/webm,video/quicktime,.mp4,.m4v,.webm,.mov';

export interface UploadedVideo {
  url: string;
  key: string;
  mimeType: string;
  sizeBytes: number;
  name: string;
}

type ChunkReply = { done: false; received: number; total: number } | ({ done: true } & UploadedVideo);

/** Type MIME fiable : certains téléphones envoient un type vide ou « application/octet-stream » */
function videoMime(file: File): string | null {
  if (Object.values(ACCEPTED).includes(file.type)) return file.type;
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  return ACCEPTED[ext] ?? null;
}

const newId = () =>
  (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`).toLowerCase();

/**
 * Envoie une vidéo par morceaux de 4 Mo (le proxy du site refuse les requêtes de plus de 4,5 Mo).
 * Chaque morceau est retenté 3 fois en cas de coupure réseau. `onProgress` reçoit un pourcentage (0–100).
 */
export async function uploadVideo(file: File, onProgress?: (percent: number) => void, signal?: AbortSignal): Promise<UploadedVideo> {
  const mimeType = videoMime(file);
  if (!mimeType) throw new Error('Format non pris en charge : choisissez une vidéo MP4 (recommandé), WebM ou MOV.');
  if (file.size > VIDEO_MAX_BYTES) throw new Error(`Vidéo trop lourde (${Math.round(file.size / 1024 / 1024)} Mo, max ${VIDEO_MAX_BYTES / 1024 / 1024} Mo). Compressez-la avant l'envoi.`);
  if (!file.size) throw new Error('Ce fichier vidéo est vide.');

  const uploadId = newId();
  const total = Math.ceil(file.size / CHUNK_BYTES);
  onProgress?.(0);
  for (let index = 0; index < total; index++) {
    if (signal?.aborted) throw new DOMException('Envoi annulé', 'AbortError');
    const blob = file.slice(index * CHUNK_BYTES, Math.min(file.size, (index + 1) * CHUNK_BYTES));
    let reply: ChunkReply | undefined;
    for (let attempt = 0; ; attempt++) {
      const form = new FormData();
      form.append('uploadId', uploadId);
      form.append('index', String(index));
      form.append('total', String(total));
      form.append('name', file.name.slice(0, 200));
      form.append('mimeType', mimeType);
      form.append('size', String(file.size));
      form.append('chunk', blob, `${index}.part`);
      try {
        reply = await api.upload<ChunkReply>('/admin/media/videos/chunk', form);
        break;
      } catch (e) {
        const status = (e as { status?: number }).status ?? 0;
        // Erreur de validation (400) : inutile de réessayer
        if (attempt >= 2 || (status >= 400 && status < 500 && status !== 408 && status !== 429)) throw e;
        await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
      }
    }
    onProgress?.(Math.round(((index + 1) / total) * 100));
    if (reply?.done) return reply;
  }
  throw new Error("L'envoi de la vidéo n'a pas abouti, réessayez.");
}
