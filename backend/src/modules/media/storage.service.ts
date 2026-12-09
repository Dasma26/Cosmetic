import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createReadStream, promises as fs } from 'fs';
import { dirname, join, normalize } from 'path';

/**
 * Stockage objet : S3 / Cloudflare R2 / Scaleway (production, derrière un CDN)
 * ou disque local (développement, servi sur /uploads).
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly driver: 'local' | 's3';
  private readonly s3?: S3Client;
  private readonly bucket: string;
  private readonly localRoot = join(process.cwd(), 'uploads');

  /** Point d'accès nettoyé : sans guillemets, sans « / » final et sans nom de bucket collé à la fin (erreur fréquente avec R2) */
  private readonly endpoint: string;

  constructor(private readonly config: ConfigService) {
    const raw = (this.config.get<string>('S3_ENDPOINT') ?? '').replace(/["'\s]/g, '');
    try {
      this.endpoint = raw ? new URL(raw).origin : '';
    } catch {
      this.endpoint = raw;
    }
    this.driver = this.config.get<'local' | 's3'>('STORAGE_DRIVER', 'local');
    this.bucket = (this.config.get<string>('S3_BUCKET', '') ?? '').replace(/["'\s]/g, '');
    if (this.driver === 's3') {
      this.s3 = new S3Client({
        region: this.config.get('S3_REGION', 'auto'),
        endpoint: this.endpoint || undefined,
        forcePathStyle: !!this.endpoint,
        credentials: {
          accessKeyId: (this.config.get<string>('S3_ACCESS_KEY_ID', '') ?? '').trim(),
          secretAccessKey: (this.config.get<string>('S3_SECRET_ACCESS_KEY', '') ?? '').trim(),
        },
      });
    }
  }

  async put(key: string, body: Buffer, contentType: string): Promise<string> {
    if (this.driver === 's3') {
      await this.s3!.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
          CacheControl: key.includes('/originals/') ? 'private, max-age=0' : 'public, max-age=31536000, immutable',
        }),
      );
    } else {
      const path = this.localPath(key);
      await fs.mkdir(dirname(path), { recursive: true });
      await fs.writeFile(path, body);
    }
    return this.publicUrl(key);
  }

  /**
   * Envoie un fichier du disque vers le stockage SANS le charger en mémoire (vidéos jusqu'à 100 Mo :
   * le petit serveur gratuit n'a que 512 Mo de RAM).
   */
  async putFile(key: string, filePath: string, size: number, contentType: string): Promise<string> {
    if (this.driver === 's3') {
      await this.s3!.send(
        new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: createReadStream(filePath), ContentLength: size, ContentType: contentType, CacheControl: 'public, max-age=31536000, immutable' }),
      );
    } else {
      const path = this.localPath(key);
      await fs.mkdir(dirname(path), { recursive: true });
      await fs.copyFile(filePath, path);
    }
    return this.publicUrl(key);
  }

  async get(key: string): Promise<Buffer> {
    if (this.driver === 's3') {
      const res = await this.s3!.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      return Buffer.from(await res.Body!.transformToByteArray());
    }
    return fs.readFile(this.localPath(key));
  }

  async delete(key: string): Promise<void> {
    try {
      if (this.driver === 's3') await this.s3!.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
      else await fs.unlink(this.localPath(key));
    } catch (e) {
      this.logger.warn(`Suppression impossible de ${key} : ${(e as Error).message}`);
    }
  }

  publicUrl(key: string): string {
    if (this.driver === 's3') {
      const base = (this.config.get<string>('S3_PUBLIC_URL') ?? '').trim() || `${this.endpoint}/${this.bucket}`;
      return `${base.replace(/\/$/, '')}/${key}`;
    }
    return `${this.config.get<string>('API_URL')}/uploads/${key}`;
  }

  /** Traduit une erreur S3 / R2 en message compréhensible */
  explain(e: unknown): string {
    const err = e as { name?: string; message?: string; Code?: string; $metadata?: { httpStatusCode?: number } };
    const code = err.Code ?? err.name ?? '';
    const status = err.$metadata?.httpStatusCode;
    if (this.driver === 's3') {
      if (!this.bucket) return 'Stockage non configuré : la variable S3_BUCKET est vide sur le serveur.';
      if (!this.endpoint) return 'Stockage non configuré : la variable S3_ENDPOINT est vide (format : https://<ID_COMPTE>.r2.cloudflarestorage.com).';
      if (code === 'NoSuchBucket') return `Le bucket « ${this.bucket} » n'existe pas : vérifiez S3_BUCKET et S3_ENDPOINT.`;
      if (code === 'AccessDenied' || status === 403) return 'Accès refusé par le stockage : le jeton R2 doit avoir la permission « Object Read & Write » sur ce bucket.';
      if (code === 'InvalidAccessKeyId' || code === 'SignatureDoesNotMatch' || status === 401)
        return 'Clés du stockage invalides : vérifiez S3_ACCESS_KEY_ID et S3_SECRET_ACCESS_KEY (sans espace ni guillemets).';
      if (/ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ETIMEDOUT/.test(`${err.message} ${code}`)) return `Stockage injoignable (${this.endpoint}) : vérifiez S3_ENDPOINT.`;
    }
    return `Envoi vers le stockage impossible (${code || 'erreur'} ${err.message ?? ''}).`.trim();
  }

  /** Test d'écriture, de lecture et de suppression — ne lève jamais d'erreur */
  async check() {
    const info = {
      driver: this.driver,
      bucket: this.bucket || null,
      endpoint: this.endpoint || null,
      publicUrl: this.publicUrl('diagnostic.txt').replace('/diagnostic.txt', ''),
    };
    const key = `_diagnostic/${Date.now()}.txt`;
    try {
      await this.put(key, Buffer.from('ok'), 'text/plain');
      const back = await this.get(key);
      await this.delete(key);
      if (back.toString() !== 'ok') return { ...info, ok: false, error: 'Lecture incohérente du stockage' };
      return { ...info, ok: true, error: null };
    } catch (e) {
      return { ...info, ok: false, error: this.explain(e) };
    }
  }

  private localPath(key: string) {
    const path = normalize(join(this.localRoot, key));
    if (!path.startsWith(this.localRoot)) throw new Error('Chemin de fichier invalide');
    return path;
  }
}
