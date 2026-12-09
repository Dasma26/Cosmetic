import { Injectable } from '@nestjs/common';
import sharp from 'sharp';

// Serveur à mémoire limitée (offre gratuite Render) : un seul traitement d'image à la fois, sans cache
sharp.cache(false);
sharp.concurrency(1);

export interface MediaEdits {
  /** Recadrage en proportions de l'image (0 → 1) */
  crop?: { x: number; y: number; w: number; h: number };
  /** Recadrage automatique centré sur le point focal : "1:1", "4:5", "16:9", "3:4" */
  ratio?: string;
  /** Rotation en degrés (multiples de 90 conseillés) */
  rotate?: number;
  flip?: boolean;
  /** 0.5 → 1.5 (1 = inchangé) */
  brightness?: number;
  contrast?: number;
  saturation?: number;
  /** none | warm | rose | soft | mono | vivid */
  filter?: string;
  /** Fond appliqué après détourage : couleur hexadécimale */
  background?: string;
  watermark?: boolean;
}

export interface Variant {
  size: 'sm' | 'md' | 'lg' | 'xl';
  format: 'webp' | 'avif' | 'jpeg';
  buffer: Buffer;
  width: number;
  height: number;
}

const SIZES: { size: Variant['size']; width: number }[] = [
  { size: 'sm', width: 400 },
  { size: 'md', width: 800 },
  { size: 'lg', width: 1280 },
  { size: 'xl', width: 1920 },
];

/** Filtres doux aux tons de la marque (matrices de recombinaison RVB) */
const FILTERS: Record<string, (img: sharp.Sharp) => sharp.Sharp> = {
  none: (img) => img,
  warm: (img) => img.recomb([[1.06, 0.02, 0], [0, 1.0, 0], [0, 0, 0.9]]),
  rose: (img) => img.recomb([[1.05, 0.03, 0.02], [0.0, 0.96, 0.02], [0.02, 0.02, 0.97]]).modulate({ saturation: 0.95 }),
  soft: (img) => img.modulate({ brightness: 1.04, saturation: 0.88 }).gamma(1.1),
  mono: (img) => img.grayscale(),
  vivid: (img) => img.modulate({ saturation: 1.18 }),
};

/** Côté maximal de l'original conservé (les versions publiées vont jusqu'à 1920 px) */
const ORIGINAL_MAX_SIDE = 3000;

export const ACCEPTED_MIME = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/heic', 'image/heif', 'image/gif'];

@Injectable()
export class ImageProcessorService {
  /**
   * Original conservé pour l'édition non destructive :
   * orientation corrigée, métadonnées supprimées (GPS inclus), limité à 3000 px.
   * Un seul décodage et un seul encodage (JPEG standard : le mode mozjpeg coûtait ~3× plus de temps
   * pour un gain de poids négligeable ; la version publiée sur le site est de toute façon recompressée).
   */
  async normalizeOriginal(input: Buffer) {
    const img = sharp(input, { failOn: 'error' }).rotate();
    const meta = await img.metadata();
    const hasAlpha = !!meta.hasAlpha;
    const pipeline = img.resize({ width: ORIGINAL_MAX_SIDE, height: ORIGINAL_MAX_SIDE, fit: 'inside', withoutEnlargement: true });
    const { data, info } = hasAlpha ? await pipeline.png({ compressionLevel: 6 }).toBuffer({ resolveWithObject: true }) : await pipeline.jpeg({ quality: 90 }).toBuffer({ resolveWithObject: true });
    return {
      buffer: data,
      width: info.width,
      height: info.height,
      mimeType: hasAlpha ? 'image/png' : 'image/jpeg',
      ext: hasAlpha ? 'png' : 'jpg',
    };
  }

  /**
   * Applique les retouches puis génère toutes les tailles en WebP/AVIF (+ JPEG pour les e-mails).
   * L'image n'est décodée qu'UNE fois : on la réduit à la plus grande taille utile (1920 px) en pixels bruts,
   * et toutes les tailles en sont dérivées. Avant, chaque format de chaque taille décodait de nouveau
   * l'original (≈10 décodages d'une photo de 12 Mpx), ce qui écrasait le petit serveur gratuit.
   */
  async renderVariants(original: Buffer, edits: MediaEdits, focal: { x: number; y: number }, watermark?: Buffer | null): Promise<Variant[]> {
    let base = await this.applyEdits(original, edits, focal);
    if (edits.watermark && watermark) base = await this.applyWatermark(base, watermark);

    const meta = await sharp(base).metadata();
    const srcWidth = meta.width ?? 0;
    const maxWidth = Math.max(1, Math.min(SIZES[SIZES.length - 1].width, srcWidth || SIZES[SIZES.length - 1].width));
    const { data, info } = await sharp(base).resize({ width: maxWidth, withoutEnlargement: true }).raw().toBuffer({ resolveWithObject: true });
    const fromRaw = () => sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } });

    const variants: Variant[] = [];
    let nativeDone = false;
    for (const { size, width } of SIZES) {
      // Jamais d'agrandissement : la première taille supérieure à l'image est générée à la largeur native
      // (une photo de 1254 px donne ainsi une version « lg » nette de 1254 px, et non 800 px)
      if (width > srcWidth && size !== 'sm') {
        if (nativeDone || srcWidth < 850) continue;
        nativeDone = true;
      }
      const resized = fromRaw().resize({ width: Math.min(width, info.width), withoutEnlargement: true });
      const webp = await resized.clone().webp({ quality: 80, effort: 2 }).toBuffer({ resolveWithObject: true });
      variants.push({ size, format: 'webp', buffer: webp.data, width: webp.info.width, height: webp.info.height });
      // AVIF : le format le plus lent à encoder. Pas en 1920 px (le WebP sert de repli, sans perte visible) ;
      // les autres tailles gardent l'AVIF, encodé à un effort réduit.
      if (size !== 'xl') {
        const avif = await resized.clone().avif({ quality: 55, effort: 1 }).toBuffer({ resolveWithObject: true });
        variants.push({ size, format: 'avif', buffer: avif.data, width: avif.info.width, height: avif.info.height });
      }
      if (size === 'md' || size === 'sm') {
        const jpeg = await resized
          .clone()
          .flatten({ background: edits.background ?? '#ffffff' })
          .jpeg({ quality: 82 })
          .toBuffer({ resolveWithObject: true });
        variants.push({ size, format: 'jpeg', buffer: jpeg.data, width: jpeg.info.width, height: jpeg.info.height });
      }
    }
    return variants;
  }

  /** Vrai si aucune retouche n'est demandée : l'original sert alors directement de base (zéro ré-encodage) */
  private hasNoEdits(e: MediaEdits): boolean {
    return !e.crop && !e.ratio && !e.rotate && !e.flip && !e.brightness && !e.contrast && !e.saturation && !e.background && (!e.filter || e.filter === 'none');
  }

  private async applyEdits(original: Buffer, e: MediaEdits, focal: { x: number; y: number }): Promise<Buffer> {
    if (this.hasNoEdits(e)) return original;
    let img = sharp(original);
    if (e.rotate) img = img.rotate(e.rotate, { background: e.background ?? '#ffffff' });
    if (e.flip) img = img.flop();
    let buf = await img.toBuffer();
    const meta = await sharp(buf).metadata();
    const W = meta.width ?? 0;
    const H = meta.height ?? 0;

    if (e.crop && e.crop.w > 0 && e.crop.h > 0) {
      const left = Math.max(0, Math.round(e.crop.x * W));
      const top = Math.max(0, Math.round(e.crop.y * H));
      const width = Math.min(W - left, Math.round(e.crop.w * W));
      const height = Math.min(H - top, Math.round(e.crop.h * H));
      if (width > 10 && height > 10) buf = await sharp(buf).extract({ left, top, width, height }).toBuffer();
    } else if (e.ratio) {
      const [rw, rh] = e.ratio.split(':').map(Number);
      if (rw > 0 && rh > 0) {
        const target = rw / rh;
        let cw = W;
        let ch = Math.round(W / target);
        if (ch > H) {
          ch = H;
          cw = Math.round(H * target);
        }
        const left = Math.min(Math.max(0, Math.round(focal.x * W - cw / 2)), W - cw);
        const top = Math.min(Math.max(0, Math.round(focal.y * H - ch / 2)), H - ch);
        buf = await sharp(buf).extract({ left, top, width: cw, height: ch }).toBuffer();
      }
    }

    let pipeline = sharp(buf);
    if (e.brightness || e.saturation) pipeline = pipeline.modulate({ brightness: e.brightness ?? 1, saturation: e.saturation ?? 1 });
    if (e.contrast && e.contrast !== 1) pipeline = pipeline.linear(e.contrast, 128 * (1 - e.contrast));
    pipeline = (FILTERS[e.filter ?? 'none'] ?? FILTERS.none)(pipeline);
    if (e.background) pipeline = pipeline.flatten({ background: e.background });
    return pipeline.toBuffer();
  }

  private async applyWatermark(base: Buffer, watermark: Buffer): Promise<Buffer> {
    const meta = await sharp(base).metadata();
    const wmWidth = Math.round((meta.width ?? 800) * 0.18);
    const wm = await sharp(watermark)
      .resize({ width: wmWidth })
      .ensureAlpha(0.55)
      .png()
      .toBuffer();
    return sharp(base).composite([{ input: wm, gravity: 'southeast', blend: 'over' }]).toBuffer();
  }

  /** Composite d'un détourage (PNG transparent) sur une couleur de fond */
  async onBackground(cutout: Buffer, color: string | null): Promise<Buffer> {
    if (!color) return sharp(cutout).png().toBuffer();
    return sharp(cutout).flatten({ background: color }).jpeg({ quality: 92 }).toBuffer();
  }
}
