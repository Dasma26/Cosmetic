import { InjectQueue } from '@nestjs/bullmq';
import { BadRequestException, ConflictException, Injectable, Logger, NotImplementedException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import type { Queue } from 'bullmq';
import { createHash, randomUUID } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { DEFAULT_JOB_OPTIONS, QUEUE_MEDIA } from '../../queues';
import { paged, paginate } from '../../common/utils';
import { TenantsService } from '../tenants/tenants.service';
import { ACCEPTED_MIME, ImageProcessorService, MediaEdits } from './image-processor.service';
import { presentMedia, StoredVariant } from './media.presenter';
import { StorageService } from './storage.service';

const MAX_BYTES = 20 * 1024 * 1024;
/** Attente maximale de la file d'attente avant de traiter la photo directement */
const QUEUE_WAIT_MS = 2500;

@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly images: ImageProcessorService,
    private readonly tenants: TenantsService,
    private readonly config: ConfigService,
    @InjectQueue(QUEUE_MEDIA) private readonly queue: Queue,
  ) {}

  // ─── Envoi ─────────────────────────────────────────────────────────────────

  async upload(tenantId: string, files: Express.Multer.File[], opts: { folder?: string; userId?: string; alt?: Record<string, string>; frame?: string; sync?: boolean; maxBytes?: number }) {
    if (!files?.length) throw new BadRequestException('Aucun fichier reçu');
    const results = [];
    for (const file of files) {
      if (!ACCEPTED_MIME.includes(file.mimetype)) throw new BadRequestException(`Format non pris en charge : ${file.originalname}`);
      if (file.size > (opts.maxBytes ?? MAX_BYTES)) throw new BadRequestException(`${file.originalname} est trop volumineux (max ${Math.round((opts.maxBytes ?? MAX_BYTES) / 1024 / 1024)} Mo)`);

      let normalized;
      try {
        normalized = await this.images.normalizeOriginal(file.buffer);
      } catch {
        throw new BadRequestException(
          `Impossible de lire ${file.originalname}. Pour les photos iPhone (HEIC), activez « Le plus compatible » dans Réglages › Appareil photo › Formats.`,
        );
      }

      const id = randomUUID();
      const originalKey = `${tenantId}/originals/${id}.${normalized.ext}`;
      try {
        await this.storage.put(originalKey, normalized.buffer, normalized.mimeType);
      } catch (e) {
        this.logger.error(`Envoi vers le stockage impossible : ${(e as Error).message}`);
        throw new ServiceUnavailableException(this.storage.explain(e));
      }

      const media = await this.prisma.media.create({
        data: {
          tenantId,
          folder: opts.folder || 'general',
          originalKey,
          originalName: file.originalname,
          mimeType: normalized.mimeType,
          width: normalized.width,
          height: normalized.height,
          sizeBytes: normalized.buffer.length,
          checksum: createHash('sha1').update(normalized.buffer).digest('hex'),
          alt: opts.alt ?? this.suggestAlt(file.originalname),
          frame: opts.frame ?? 'ROUNDED',
          uploadedById: opts.userId,
          status: 'PROCESSING',
        },
      });
      // Petits envois (≤ 4 photos) : traitement immédiat, la photo s'affiche tout de suite et la cause
      // d'une éventuelle erreur est connue. Gros lots : file d'attente, avec repli immédiat si Redis est indisponible.
      const inline = opts.sync || files.length <= 4;
      if (inline) {
        await this.processSafely(media.id, normalized.buffer);
        results.push(this.present(await this.prisma.media.findUniqueOrThrow({ where: { id: media.id } })));
      } else {
        results.push(this.present(await this.enqueueOrProcess(media.id, media)));
      }
    }
    return results;
  }

  /** Traitement immédiat : une erreur de traitement ne perd pas la photo (statut FAILED, relançable) */
  private async processSafely(mediaId: string, source?: Buffer) {
    try {
      await this.process(mediaId, source);
    } catch (e) {
      this.logger.error(`Traitement immédiat de ${mediaId} échoué : ${(e as Error).message}`);
      throw new ServiceUnavailableException(`La photo a été reçue mais n'a pas pu être traitée : ${(e as Error).message}`);
    }
  }

  /**
   * File d'attente si disponible, sinon traitement dans la requête.
   * Sans Redis, `queue.add` réessaie la connexion de longues secondes avant d'échouer : on n'attend donc
   * la file que 2,5 s au plus, puis on traite directement (chaque photo ne paie plus ce délai).
   */
  private async enqueueOrProcess<T extends { id: string }>(mediaId: string, media: T): Promise<T> {
    try {
      let timer: NodeJS.Timeout | undefined;
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Redis ne répond pas')), QUEUE_WAIT_MS);
      });
      try {
        await Promise.race([this.queue.add('process', { mediaId }, DEFAULT_JOB_OPTIONS), timeout]);
      } finally {
        clearTimeout(timer);
      }
      return media;
    } catch (e) {
      this.logger.warn(`File « media » indisponible (${(e as Error).message}) : traitement immédiat`);
      await this.processSafely(mediaId);
      return (await this.prisma.media.findUniqueOrThrow({ where: { id: mediaId } })) as unknown as T;
    }
  }

  /** Test complet du stockage (écriture, lecture, suppression) pour le diagnostic de l'admin */
  async diagnostic() {
    return this.storage.check();
  }

  // ─── Traitement (exécuté par la file media) ────────────────────────────────

  /** `knownOriginal` : l'original qui vient d'être reçu, déjà en mémoire (évite de le retélécharger du stockage) */
  async process(mediaId: string, knownOriginal?: Buffer) {
    const media = await this.prisma.media.findUnique({ where: { id: mediaId } });
    if (!media) return;
    const edits = (media.edits ?? {}) as MediaEdits & { cutoutKey?: string };
    try {
      const source = knownOriginal && !edits.cutoutKey ? knownOriginal : await this.storage.get(edits.cutoutKey ?? media.originalKey);
      const watermark = edits.watermark ? await this.loadWatermark(media.tenantId) : null;
      const variants = await this.images.renderVariants(source, edits, { x: media.focalX, y: media.focalY }, watermark);

      const version = Date.now().toString(36);
      // Envois vers le stockage en parallèle (9 fichiers par photo) au lieu d'un par un
      const stored: StoredVariant[] = await Promise.all(
        variants.map(async (v) => {
          const key = `${media.tenantId}/media/${media.id}/${version}-${v.size}.${v.format === 'jpeg' ? 'jpg' : v.format}`;
          const url = await this.storage.put(key, v.buffer, `image/${v.format}`);
          return { size: v.size, format: v.format, key, url, width: v.width, height: v.height };
        }),
      );
      const previous = (media.variants as unknown as StoredVariant[]) ?? [];
      await this.prisma.media.update({ where: { id: mediaId }, data: { variants: stored as unknown as Prisma.InputJsonValue, status: 'READY' } });
      await Promise.all(previous.map((p) => this.storage.delete(p.key)));
    } catch (e) {
      this.logger.error(`Traitement de ${mediaId} échoué : ${(e as Error).message}`);
      await this.prisma.media.update({ where: { id: mediaId }, data: { status: 'FAILED' } });
      throw e;
    }
  }

  // ─── Édition ───────────────────────────────────────────────────────────────

  async updateEdits(tenantId: string, id: string, edits: MediaEdits, focal?: { x: number; y: number }) {
    const media = await this.getOwned(tenantId, id);
    const current = (media.edits ?? {}) as Record<string, unknown>;
    const next = { ...edits, ...(current.cutoutKey ? { cutoutKey: current.cutoutKey } : {}) };
    const updated = await this.prisma.media.update({
      where: { id },
      data: {
        edits: next as Prisma.InputJsonValue,
        focalX: focal ? clamp01(focal.x) : undefined,
        focalY: focal ? clamp01(focal.y) : undefined,
        status: 'PROCESSING',
      },
    });
    return this.present(await this.enqueueOrProcess(id, updated));
  }

  /** Retour à la photo d'origine (aucune retouche, détourage annulé) */
  async resetEdits(tenantId: string, id: string) {
    const media = await this.getOwned(tenantId, id);
    const cutoutKey = (media.edits as Record<string, string> | null)?.cutoutKey;
    if (cutoutKey) await this.storage.delete(cutoutKey);
    const updated = await this.prisma.media.update({ where: { id }, data: { edits: {}, focalX: 0.5, focalY: 0.5, status: 'PROCESSING' } });
    return this.present(await this.enqueueOrProcess(id, updated));
  }

  /** Détourage IA (remove.bg) puis fond blanc, rose pâle ou transparent */
  async removeBackground(tenantId: string, id: string, background: string | null) {
    const apiKey = this.config.get<string>('REMOVE_BG_API_KEY');
    if (!apiKey) throw new NotImplementedException('Détourage non configuré (clé REMOVE_BG_API_KEY manquante)');
    const media = await this.getOwned(tenantId, id);
    const original = await this.storage.get(media.originalKey);

    const form = new FormData();
    form.append('image_file', new Blob([new Uint8Array(original)]), 'image.jpg');
    form.append('size', 'auto');
    form.append('format', 'png');
    const res = await fetch('https://api.remove.bg/v1.0/removebg', { method: 'POST', headers: { 'X-Api-Key': apiKey }, body: form });
    if (!res.ok) throw new BadRequestException(`Détourage impossible (${res.status})`);
    const cutout = Buffer.from(await res.arrayBuffer());

    const cutoutKey = `${tenantId}/originals/${id}-cutout.png`;
    await this.storage.put(cutoutKey, await this.images.onBackground(cutout, null), 'image/png');
    const edits = { ...((media.edits as object) ?? {}), cutoutKey, background: background ?? undefined };
    const updated = await this.prisma.media.update({ where: { id }, data: { edits, status: 'PROCESSING' } });
    return this.present(await this.enqueueOrProcess(id, updated));
  }

  async updateMeta(tenantId: string, id: string, data: { alt?: Record<string, string>; folder?: string; frame?: string }) {
    await this.getOwned(tenantId, id);
    return this.present(await this.prisma.media.update({ where: { id }, data }));
  }

  // ─── Bibliothèque ──────────────────────────────────────────────────────────

  async list(tenantId: string, q: { folder?: string; q?: string; page?: number; pageSize?: number; missingAlt?: boolean }) {
    const { skip, take, page, pageSize } = paginate(q.page, q.pageSize ?? 40);
    const where: Prisma.MediaWhereInput = {
      tenantId,
      ...(q.folder ? { folder: q.folder } : {}),
      ...(q.q ? { originalName: { contains: q.q, mode: 'insensitive' } } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.media.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
      this.prisma.media.count({ where }),
    ]);
    const tenant = await this.tenants.getById(tenantId);
    let presented = items.map((m) => ({ ...this.present(m), missingAlt: tenant.locales.filter((l) => !(m.alt as Record<string, string>)?.[l]) }));
    if (q.missingAlt) presented = presented.filter((m) => m.missingAlt.length > 0);
    return paged(presented, total, page, pageSize);
  }

  async folders(tenantId: string) {
    const rows = await this.prisma.media.groupBy({ by: ['folder'], where: { tenantId }, _count: { _all: true }, orderBy: { folder: 'asc' } });
    return rows.map((r) => ({ folder: r.folder, count: r._count._all }));
  }

  async get(tenantId: string, id: string) {
    const media = await this.getOwned(tenantId, id);
    return { ...this.present(media), originalName: media.originalName, edits: media.edits, folder: media.folder, sizeBytes: media.sizeBytes, usages: await this.usages(tenantId, id) };
  }

  /** Pages et fiches qui utilisent l'image */
  async usages(tenantId: string, id: string) {
    const [products, services, gallery, pages] = await Promise.all([
      this.prisma.productImage.findMany({ where: { mediaId: id }, include: { product: { select: { id: true, name: true, slug: true } } } }),
      this.prisma.serviceImage.findMany({ where: { mediaId: id }, include: { service: { select: { id: true, name: true, slug: true } } } }),
      this.prisma.galleryItem.findMany({ where: { mediaId: id }, select: { id: true } }),
      this.prisma.$queryRaw<{ id: string; slug: string; title: unknown }[]>(
        Prisma.sql`SELECT id, slug, title FROM "Page" WHERE "tenantId" = ${tenantId} AND blocks::text LIKE ${'%' + id + '%'}`,
      ),
    ]);
    return [
      ...products.map((p) => ({ type: 'product', id: p.product.id, name: p.product.name, slug: p.product.slug })),
      ...services.map((s) => ({ type: 'service', id: s.service.id, name: s.service.name, slug: s.service.slug })),
      ...gallery.map((g) => ({ type: 'gallery', id: g.id })),
      ...pages.map((p) => ({ type: 'page', id: p.id, name: p.title, slug: p.slug })),
    ];
  }

  async remove(tenantId: string, id: string, force = false) {
    const media = await this.getOwned(tenantId, id);
    const usages = await this.usages(tenantId, id);
    if (usages.length && !force) throw new ConflictException({ message: 'Image utilisée ailleurs', usages });
    const variants = (media.variants as unknown as StoredVariant[]) ?? [];
    const cutoutKey = (media.edits as Record<string, string> | null)?.cutoutKey;
    await this.prisma.media.delete({ where: { id } });
    await Promise.all([media.originalKey, cutoutKey, ...variants.map((v) => v.key)].filter(Boolean).map((k) => this.storage.delete(k!)));
    return { deleted: true };
  }

  present(media: Parameters<typeof presentMedia>[0]) {
    return presentMedia(media)!;
  }

  // ─── Interne ───────────────────────────────────────────────────────────────

  private async getOwned(tenantId: string, id: string) {
    const media = await this.prisma.media.findFirst({ where: { id, tenantId } });
    if (!media) throw new BadRequestException('Image introuvable');
    return media;
  }

  /** Texte alternatif proposé à partir du nom de fichier, à corriger par l'administratrice */
  private suggestAlt(filename: string): Record<string, string> {
    const base = filename
      .replace(/\.[a-z0-9]+$/i, '')
      .replace(/^(img|dsc|pxl|image|photo)[-_]?\d*/i, '')
      .replace(/[-_]+/g, ' ')
      .replace(/\d{6,}/g, '')
      .trim();
    return base.length > 2 ? { fr: base, en: base } : {};
  }

  private async loadWatermark(tenantId: string): Promise<Buffer | null> {
    const settings = await this.tenants.getSettings(tenantId);
    const url = (settings.branding.watermarkUrl ?? settings.branding.logoUrl) as string | undefined;
    if (!url) return null;
    try {
      const res = await fetch(url);
      return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
    } catch {
      return null;
    }
  }
}

function clamp01(n: number) {
  return Math.min(1, Math.max(0, Number(n) || 0.5));
}
