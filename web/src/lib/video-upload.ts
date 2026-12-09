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

/** Nombre de morceaux envoyés en même temps : le temps d'aller-retour de chaque requête se chevauche */
const PARALLEL = 3;

/**
 * Envoie une vidéo par morceaux de 4 Mo (le proxy du site refuse les requêtes de plus de 4,5 Mo), trois à la fois.
 * Chaque morceau est retenté 3 fois en cas de coupure réseau. `onProgress` reçoit un pourcentage (0–100) ;
 * il reste à 99 % tant que le serveur n'a pas fini d'assembler et d'enregistrer la vidéo.
 */
export async function uploadVideo(file: File, onProgress?: (percent: number) => void, signal?: AbortSignal): Promise<UploadedVideo> {
  const mimeType = videoMime(file);
  if (!mimeType) throw new Error('Format non pris en charge : choisissez une vidéo MP4 (recommandé), WebM ou MOV.');
  if (file.size > VIDEO_MAX_BYTES) throw new Error(`Vidéo trop lourde (${Math.round(file.size / 1024 / 1024)} Mo, max ${VIDEO_MAX_BYTES / 1024 / 1024} Mo). Compressez-la avant l'envoi.`);
  if (!file.size) throw new Error('Ce fichier vidéo est vide.');

  const uploadId = newId();
  const total = Math.ceil(file.size / CHUNK_BYTES);
  onProgress?.(0);

  const sendChunk = async (index: number): Promise<ChunkReply> => {
    const blob = file.slice(index * CHUNK_BYTES, Math.min(file.size, (index + 1) * CHUNK_BYTES));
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
        return await api.upload<ChunkReply>('/admin/media/videos/chunk', form);
      } catch (e) {
        const status = (e as { status?: number }).status ?? 0;
        // Erreur de validation (400) : inutile de réessayer
        if (attempt >= 2 || (status >= 400 && status < 500 && status !== 408 && status !== 429)) throw e;
        await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
      }
    }
  };

  let next = 0;
  let completed = 0;
  let failed = false;
  let final: UploadedVideo | undefined;
  const worker = async () => {
    while (!failed) {
      if (signal?.aborted) throw new DOMException('Envoi annulé', 'AbortError');
      const index = next++;
      if (index >= total) return;
      try {
        const reply = await sendChunk(index);
        completed++;
        onProgress?.(Math.min(99, Math.round((completed / total) * 100)));
        if (reply.done) final = reply;
      } catch (e) {
        failed = true; // les autres tâches s'arrêtent après leur morceau en cours
        throw e;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, total) }, worker));
  if (!final) throw new Error("L'envoi de la vidéo n'a pas abouti, réessayez.");
  onProgress?.(100);
  return final;
}
