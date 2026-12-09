import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { promises as fs } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { StorageService } from './storage.service';

/** Formats acceptés : MP4 (recommandé), WebM, MOV (iPhone) */
export const VIDEO_MIME: Record<string, string> = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' };
/** Taille maximale d'une vidéo (fichier complet) */
export const VIDEO_MAX_BYTES = 100 * 1024 * 1024;
/** Taille maximale d'un morceau : sous la limite de 4,5 Mo du proxy de l'hébergeur web */
export const VIDEO_CHUNK_MAX_BYTES = 4 * 1024 * 1024;

const TMP_ROOT = join(tmpdir(), 'dasma-video-chunks');
const STALE_MS = 2 * 60 * 60 * 1000;

export interface VideoChunkInput {
  uploadId: string;
  index: number;
  total: number;
  name: string;
  mimeType: string;
  size: number;
}

/**
 * Envoi de vidéos par morceaux (≤ 4 Mo chacun) : le navigateur découpe le fichier, chaque morceau
 * passe par le proxy /api du site sans dépasser sa limite, et le serveur rassemble le tout avant de
 * l'enregistrer dans le stockage (R2 / S3 ou disque local). Aucun réglage CORS supplémentaire n'est nécessaire.
 */
@Injectable()
export class VideoUploadService {
  private readonly logger = new Logger(VideoUploadService.name);
  /** Envois en cours d'assemblage : un seul assemblage par vidéo, même si les morceaux arrivent en parallèle */
  private readonly assembling = new Set<string>();
  private lastCleanup = 0;

  constructor(private readonly storage: StorageService) {}

  async receiveChunk(tenantId: string, chunk: Express.Multer.File | undefined, input: VideoChunkInput) {
    if (!chunk?.buffer?.length) throw new BadRequestException('Morceau de vidéo manquant');
    const ext = VIDEO_MIME[input.mimeType];
    if (!ext) throw new BadRequestException('Format vidéo non pris en charge : utilisez un fichier MP4, WebM ou MOV');
    if (input.size > VIDEO_MAX_BYTES) throw new BadRequestException(`Vidéo trop volumineuse (max ${VIDEO_MAX_BYTES / 1024 / 1024} Mo). Compressez-la avant l’envoi.`);
    const expectedTotal = Math.ceil(input.size / VIDEO_CHUNK_MAX_BYTES);
    if (input.total !== expectedTotal || input.index >= input.total) throw new BadRequestException('Découpage de la vidéo incohérent, recommencez l’envoi');
    if (chunk.size > VIDEO_CHUNK_MAX_BYTES) throw new BadRequestException('Morceau de vidéo trop volumineux');
    if (!/^[\w-]{8,64}$/.test(input.uploadId)) throw new BadRequestException('Identifiant d’envoi invalide');

    void this.cleanupStale();
    const dir = join(TMP_ROOT, tenantId.replace(/[^\w-]/g, ''), input.uploadId);
    await fs.mkdir(dir, { recursive: true });
    // Écriture atomique : un morceau n'est « reçu » que s'il est complet (le client en envoie plusieurs à la fois)
    const part = join(dir, String(input.index));
    await fs.writeFile(`${part}.tmp`, chunk.buffer);
    await fs.rename(`${part}.tmp`, part);

    const parts = (await fs.readdir(dir)).filter((f) => /^\d+$/.test(f));
    if (parts.length < input.total) return { done: false as const, received: parts.length, total: input.total };

    const lock = `${tenantId}/${input.uploadId}`;
    if (this.assembling.has(lock)) return { done: false as const, received: parts.length, total: input.total };
    this.assembling.add(lock);
    let keepParts = false;
    try {
      // Assemblage sur disque, morceau par morceau : la mémoire reste constante (4 Mo) quelle que soit la vidéo
      const assembled = join(dir, 'assembled.bin');
      const out = await fs.open(assembled, 'w');
      let length = 0;
      let head: Buffer | undefined;
      try {
        for (let i = 0; i < input.total; i++) {
          const buf = await fs.readFile(join(dir, String(i)));
          if (i === 0) head = buf.subarray(0, 16);
          await out.write(buf);
          length += buf.length;
        }
      } finally {
        await out.close();
      }
      if (length !== input.size) throw new BadRequestException('Vidéo incomplète, recommencez l’envoi');
      if (!head || !this.looksLikeVideo(head, ext)) throw new BadRequestException('Ce fichier ne semble pas être une vidéo valide');

      const key = `${tenantId}/videos/${input.uploadId}.${ext}`;
      let url: string;
      try {
        url = await this.storage.putFile(key, assembled, length, input.mimeType);
      } catch (e) {
        keepParts = true; // on garde les morceaux : le client peut relancer le dernier envoi sans tout renvoyer
        this.logger.error(`Envoi de la vidéo vers le stockage impossible : ${(e as Error).message}`);
        throw new ServiceUnavailableException(this.storage.explain(e));
      }
      return { done: true as const, url, key, mimeType: input.mimeType, sizeBytes: length, name: input.name };
    } finally {
      this.assembling.delete(lock);
      if (!keepParts) await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  /** Vérifie la signature du fichier (pas seulement l'extension annoncée par le navigateur) */
  private looksLikeVideo(head: Buffer, ext: string): boolean {
    if (head.length < 12) return false;
    if (ext === 'webm') return head.readUInt32BE(0) === 0x1a45dfa3;
    return head.toString('ascii', 4, 8) === 'ftyp';
  }

  /** Supprime les envois abandonnés (onglet fermé en cours de route) — au plus une fois toutes les 10 minutes */
  private async cleanupStale() {
    if (Date.now() - this.lastCleanup < 10 * 60 * 1000) return;
    this.lastCleanup = Date.now();
    try {
      const tenants = await fs.readdir(TMP_ROOT);
      for (const t of tenants) {
        for (const u of await fs.readdir(join(TMP_ROOT, t))) {
          const p = join(TMP_ROOT, t, u);
          const st = await fs.stat(p);
          if (Date.now() - st.mtimeMs > STALE_MS) await fs.rm(p, { recursive: true, force: true });
        }
      }
    } catch {
      /* dossier temporaire absent : rien à nettoyer */
    }
  }
}
