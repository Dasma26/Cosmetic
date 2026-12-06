import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { promises as fs } from 'fs';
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

  constructor(private readonly config: ConfigService) {
    this.driver = this.config.get<'local' | 's3'>('STORAGE_DRIVER', 'local');
    this.bucket = this.config.get<string>('S3_BUCKET', '');
    if (this.driver === 's3') {
      this.s3 = new S3Client({
        region: this.config.get('S3_REGION', 'auto'),
        endpoint: this.config.get('S3_ENDPOINT') || undefined,
        forcePathStyle: !!this.config.get('S3_ENDPOINT'),
        credentials: {
          accessKeyId: this.config.get<string>('S3_ACCESS_KEY_ID', ''),
          secretAccessKey: this.config.get<string>('S3_SECRET_ACCESS_KEY', ''),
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
      const base = this.config.get<string>('S3_PUBLIC_URL') || `${this.config.get('S3_ENDPOINT')}/${this.bucket}`;
      return `${base.replace(/\/$/, '')}/${key}`;
    }
    return `${this.config.get<string>('API_URL')}/uploads/${key}`;
  }

  private localPath(key: string) {
    const path = normalize(join(this.localRoot, key));
    if (!path.startsWith(this.localRoot)) throw new Error('Chemin de fichier invalide');
    return path;
  }
}
