import { Body, Controller, Get, HttpCode, Logger, Module, Post, Req, ServiceUnavailableException } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { Public } from '../../common/decorators';
import { PrismaService } from '../../prisma/prisma.service';
import type { AppRequest } from '../../common/types';

/** Erreur survenue dans le navigateur d'un visiteur (signalée automatiquement par le site) */
export class ClientErrorDto {
  @IsString()
  @MaxLength(600)
  message!: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  page?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  digest?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  kind?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1500)
  stack?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  build?: string;
}

@ApiExcludeController()
@Public()
@Controller('health')
export class HealthController {
  private readonly logger = new Logger('ClientError');

  constructor(private readonly prisma: PrismaService) {}

  /** Sonde pour l'hébergeur / l'orchestrateur : l'API répond et la base est joignable */
  @Get()
  async check() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException({ status: 'error', database: 'down' });
    }
    return { status: 'ok', uptime: Math.round(process.uptime()), time: new Date().toISOString() };
  }

  /**
   * Journal des plantages côté navigateur : chaque erreur affichée « Petit contretemps »
   * (ou erreur JavaScript non rattrapée) arrive ici et apparaît dans les journaux de l'hébergeur
   * (Render → Logs, filtre « ClientError »). Aucune donnée personnelle n'est enregistrée.
   */
  @Post('client-error')
  @HttpCode(204)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  report(@Body() dto: ClientErrorDto, @Req() req: AppRequest) {
    const ua = String(req.headers['user-agent'] ?? '').slice(0, 160);
    const parts = [
      `[${dto.kind ?? 'error'}]`,
      dto.message.replace(/\s+/g, ' ').trim(),
      dto.page ? `page=${dto.page}` : '',
      dto.digest ? `digest=${dto.digest}` : '',
      dto.build ? `build=${dto.build}` : '',
      `ua=${ua}`,
    ].filter(Boolean);
    this.logger.warn(parts.join(' | '));
    if (dto.stack) this.logger.warn(dto.stack.split('\n').slice(0, 8).join('\n'));
  }
}

@Module({ controllers: [HealthController] })
export class HealthModule {}
