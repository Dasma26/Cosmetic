import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, UploadedFile, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { CurrentUser, RequirePermission, Roles, TenantId } from '../../common/decorators';
import type { AuthUser } from '../../common/types';
import { QUEUE_MEDIA } from '../../queues';
import { MediaService } from './media.service';
import { VIDEO_CHUNK_MAX_BYTES, VIDEO_MAX_BYTES, VIDEO_MIME, VideoUploadService } from './video-upload.service';

const FRAMES = ['ARCH', 'ROUNDED', 'CIRCLE', 'OFFSET_BORDER', 'POLAROID', 'BLUSH_LEAVES', 'NONE'];

class UploadMediaDto {
  @IsOptional() @IsString() folder?: string;
  @IsOptional() @IsIn(FRAMES) frame?: string;
}

class CropDto {
  @IsNumber() @Min(0) @Max(1) x!: number;
  @IsNumber() @Min(0) @Max(1) y!: number;
  @IsNumber() @Min(0) @Max(1) w!: number;
  @IsNumber() @Min(0) @Max(1) h!: number;
}

class FocalDto {
  @IsNumber() @Min(0) @Max(1) x!: number;
  @IsNumber() @Min(0) @Max(1) y!: number;
}

class EditMediaDto {
  @IsOptional() @ValidateNested() @Type(() => CropDto) crop?: CropDto;
  @IsOptional() @IsIn(['1:1', '4:5', '3:4', '16:9', '9:16']) ratio?: string;
  @IsOptional() @IsNumber() rotate?: number;
  @IsOptional() @IsBoolean() flip?: boolean;
  @IsOptional() @IsNumber() @Min(0.5) @Max(1.5) brightness?: number;
  @IsOptional() @IsNumber() @Min(0.5) @Max(1.5) contrast?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(2) saturation?: number;
  @IsOptional() @IsIn(['none', 'warm', 'rose', 'soft', 'mono', 'vivid']) filter?: string;
  @IsOptional() @Matches(/^#[0-9a-fA-F]{6}$/) background?: string;
  @IsOptional() @IsBoolean() watermark?: boolean;
  @IsOptional() @ValidateNested() @Type(() => FocalDto) focal?: FocalDto;
}

class UpdateMediaDto {
  @IsOptional() @IsObject() alt?: Record<string, string>;
  @IsOptional() @IsString() folder?: string;
  @IsOptional() @IsIn(FRAMES) frame?: string;
}

class RemoveBackgroundDto {
  /** Couleur du nouveau fond (#FFFFFF blanc, #F7EAE6 rose pâle) ou null pour transparent */
  @IsOptional() @Matches(/^#[0-9a-fA-F]{6}$/) background?: string;
}

/** Un morceau d'une vidéo envoyée en plusieurs fois (multipart : champ « chunk ») */
class VideoChunkDto {
  @Matches(/^[a-z0-9-]{8,64}$/) uploadId!: string;
  @Type(() => Number) @IsInt() @Min(0) index!: number;
  @Type(() => Number) @IsInt() @Min(1) @Max(Math.ceil(VIDEO_MAX_BYTES / VIDEO_CHUNK_MAX_BYTES)) total!: number;
  @IsString() @MaxLength(200) name!: string;
  @IsIn(Object.keys(VIDEO_MIME)) mimeType!: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(VIDEO_MAX_BYTES) size!: number;
}

class ListMediaQuery {
  @IsOptional() @IsString() folder?: string;
  @IsOptional() @IsString() q?: string;
  @IsOptional() @Type(() => Number) @IsNumber() page?: number;
  @IsOptional() @Type(() => Number) @IsNumber() pageSize?: number;
  @IsOptional() @Transform(({ value }) => value === 'true' || value === true) @IsBoolean() missingAlt?: boolean;
}

@ApiTags('Admin · Studio photo')
@Roles('ADMIN', 'STAFF')
@RequirePermission('catalog')
@Controller('admin/media')
export class MediaController {
  constructor(
    private readonly media: MediaService,
    private readonly videos: VideoUploadService,
  ) {}

  @ApiConsumes('multipart/form-data')
  @Post()
  @UseInterceptors(FilesInterceptor('files', 20, { limits: { fileSize: 20 * 1024 * 1024 } }))
  upload(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @UploadedFiles() files: Express.Multer.File[], @Body() dto: UploadMediaDto) {
    return this.media.upload(tenantId, files, { folder: dto.folder, frame: dto.frame, userId: user.id });
  }

  /** Vidéo (accueil, rituel…) envoyée par morceaux de 4 Mo ; le dernier morceau renvoie l'URL publique */
  @ApiConsumes('multipart/form-data')
  @Throttle({ default: { limit: 400, ttl: 60_000 } })
  @HttpCode(200)
  @Post('videos/chunk')
  @UseInterceptors(FileInterceptor('chunk', { limits: { fileSize: VIDEO_CHUNK_MAX_BYTES } }))
  uploadVideoChunk(@TenantId() tenantId: string, @UploadedFile() chunk: Express.Multer.File, @Body() dto: VideoChunkDto) {
    return this.videos.receiveChunk(tenantId, chunk, dto);
  }

  /** Diagnostic du stockage (R2 / S3) : écriture, lecture, suppression */
  @Get('diagnostic')
  diagnostic() {
    return this.media.diagnostic();
  }

  @Get()
  list(@TenantId() tenantId: string, @Query() q: ListMediaQuery) {
    return this.media.list(tenantId, q);
  }

  @Get('folders')
  folders(@TenantId() tenantId: string) {
    return this.media.folders(tenantId);
  }

  @Get(':id')
  get(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.media.get(tenantId, id);
  }

  @Patch(':id')
  update(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: UpdateMediaDto) {
    return this.media.updateMeta(tenantId, id, dto);
  }

  /** Recadrage, rotation, luminosité, contraste, saturation, filtres, point focal, filigrane */
  @Patch(':id/edits')
  edit(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: EditMediaDto) {
    const { focal, ...edits } = dto;
    return this.media.updateEdits(tenantId, id, edits, focal);
  }

  @HttpCode(200)
  @Post(':id/reset')
  reset(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.media.resetEdits(tenantId, id);
  }

  @HttpCode(200)
  @Post(':id/remove-background')
  removeBackground(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: RemoveBackgroundDto) {
    return this.media.removeBackground(tenantId, id, dto.background ?? null);
  }

  @Delete(':id')
  remove(@TenantId() tenantId: string, @Param('id') id: string, @Query('force') force?: string) {
    return this.media.remove(tenantId, id, force === 'true');
  }
}

/** Traitement des images en arrière-plan (redimensionnement, WebP/AVIF, retouches) */
@Processor(QUEUE_MEDIA, { concurrency: 2 })
export class MediaProcessor extends WorkerHost {
  constructor(private readonly media: MediaService) {
    super();
  }

  async process(job: Job<{ mediaId: string }>) {
    await this.media.process(job.data.mediaId);
  }
}
