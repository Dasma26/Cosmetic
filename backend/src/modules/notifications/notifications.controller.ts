import { BadRequestException, Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsObject, IsOptional, IsString, IsUrl, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { PrismaService } from '../../prisma/prisma.service';
import { CurrentUser, Public, RequirePermission, Roles, TenantId } from '../../common/decorators';
import { PaginationQuery } from '../../common/dto/common.dto';
import { paged, paginate } from '../../common/utils';
import type { AuthUser } from '../../common/types';
import { DEFAULT_EMAIL_TEMPLATES } from './default-templates';
import { NotificationsService } from './notifications.service';
import { PushService } from './push.service';
import { TemplatesService } from './templates.service';

class PushKeysDto {
  @IsString() p256dh!: string;
  @IsString() auth!: string;
}

class PushSubscribeDto {
  @IsUrl({ require_tld: false }) endpoint!: string;
  @ValidateNested() @Type(() => PushKeysDto) keys!: PushKeysDto;
}

class PushUnsubscribeDto {
  @IsString() endpoint!: string;
}

class UpdateTemplateDto {
  @IsOptional() @IsObject() subject?: Record<string, string>;
  @IsOptional() @IsObject() html?: Record<string, string>;
  @IsOptional() @IsObject() push?: Record<string, { title: string; body: string }>;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

class PreviewTemplateDto {
  @IsOptional() @IsString() locale?: string;
  @IsOptional() @IsString() subject?: string;
  @IsOptional() @IsString() html?: string;
}

// ─── Espace cliente : centre de notifications & abonnement push ──────────────

@ApiTags('Notifications')
@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly push: PushService,
  ) {}

  /** Clé publique VAPID pour l'abonnement côté navigateur */
  @Public()
  @Get('push/public-key')
  publicKey() {
    return { publicKey: this.push.publicKey, enabled: this.push.enabled };
  }

  @Post('push/subscribe')
  async subscribe(@CurrentUser() user: AuthUser, @TenantId() tenantId: string, @Body() dto: PushSubscribeDto) {
    await this.prisma.pushSubscription.upsert({
      where: { endpoint: dto.endpoint },
      create: { tenantId, userId: user.id, endpoint: dto.endpoint, p256dh: dto.keys.p256dh, auth: dto.keys.auth },
      update: { userId: user.id, p256dh: dto.keys.p256dh, auth: dto.keys.auth },
    });
    return { subscribed: true };
  }

  @HttpCode(200)
  @Post('push/unsubscribe')
  async unsubscribe(@CurrentUser() user: AuthUser, @Body() dto: PushUnsubscribeDto) {
    await this.prisma.pushSubscription.deleteMany({ where: { endpoint: dto.endpoint, userId: user.id } });
    return { subscribed: false };
  }

  @Get()
  async list(@CurrentUser() user: AuthUser, @Query() q: PaginationQuery) {
    const { skip, take, page, pageSize } = paginate(q.page, q.pageSize);
    const where = { userId: user.id };
    const [items, total, unread] = await Promise.all([
      this.prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({ where: { ...where, readAt: null } }),
    ]);
    return { ...paged(items, total, page, pageSize), unread };
  }

  @Get('unread-count')
  async unread(@CurrentUser() user: AuthUser) {
    return { unread: await this.prisma.notification.count({ where: { userId: user.id, readAt: null } }) };
  }

  @HttpCode(200)
  @Post('read-all')
  async readAll(@CurrentUser() user: AuthUser) {
    await this.prisma.notification.updateMany({ where: { userId: user.id, readAt: null }, data: { readAt: new Date() } });
    return { ok: true };
  }

  @HttpCode(200)
  @Post(':id/read')
  async read(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    await this.prisma.notification.updateMany({ where: { id, userId: user.id }, data: { readAt: new Date() } });
    return { ok: true };
  }

  @Delete(':id')
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    await this.prisma.notification.deleteMany({ where: { id, userId: user.id } });
    return { ok: true };
  }
}

// ─── Admin : modèles d'e-mails & journal d'envoi ─────────────────────────────

@ApiTags('Admin · Notifications')
@Roles('ADMIN', 'STAFF')
@RequirePermission('settings')
@Controller('admin/email-templates')
export class AdminEmailTemplatesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly templates: TemplatesService,
    private readonly notifications: NotificationsService,
  ) {}

  @Get()
  async list(@TenantId() tenantId: string) {
    const rows = await this.prisma.emailTemplate.findMany({ where: { tenantId }, orderBy: { key: 'asc' } });
    // Les modèles par défaut absents en base apparaissent aussi (création à la première modification)
    const known = new Set(rows.map((r) => r.key));
    const missing = DEFAULT_EMAIL_TEMPLATES.filter((d) => !known.has(d.key)).map((d) => ({ ...d, id: null, isActive: true, isDefault: true }));
    return [...rows, ...missing];
  }

  @Get('logs')
  async logs(@TenantId() tenantId: string, @Query() q: PaginationQuery) {
    const { skip, take, page, pageSize } = paginate(q.page, q.pageSize);
    const where = { tenantId, ...(q.q ? { OR: [{ to: { contains: q.q, mode: 'insensitive' as const } }, { templateKey: { contains: q.q } }] } : {}) };
    const [items, total] = await Promise.all([
      this.prisma.emailLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
      this.prisma.emailLog.count({ where }),
    ]);
    return paged(items, total, page, pageSize);
  }

  @Get(':key')
  async get(@TenantId() tenantId: string, @Param('key') key: string) {
    const row = await this.prisma.emailTemplate.findUnique({ where: { tenantId_key: { tenantId, key } } });
    const def = DEFAULT_EMAIL_TEMPLATES.find((d) => d.key === key);
    if (!row && !def) throw new NotFoundException('Modèle introuvable');
    return row ?? { ...def, isActive: true, isDefault: true };
  }

  @Put(':key')
  async update(@TenantId() tenantId: string, @Param('key') key: string, @Body() dto: UpdateTemplateDto) {
    for (const source of [...Object.values(dto.subject ?? {}), ...Object.values(dto.html ?? {})]) {
      const error = this.templates.validate(source);
      if (error) throw new BadRequestException(`Erreur de syntaxe dans le modèle : ${error}`);
    }
    const def = DEFAULT_EMAIL_TEMPLATES.find((d) => d.key === key);
    return this.prisma.emailTemplate.upsert({
      where: { tenantId_key: { tenantId, key } },
      create: {
        tenantId,
        key,
        subject: dto.subject ?? def?.subject ?? {},
        html: dto.html ?? def?.html ?? {},
        push: dto.push ?? def?.push ?? {},
        isActive: dto.isActive ?? true,
      },
      update: { subject: dto.subject, html: dto.html, push: dto.push, isActive: dto.isActive },
    });
  }

  /** Restaure le modèle d'origine */
  @HttpCode(200)
  @Post(':key/reset')
  async reset(@TenantId() tenantId: string, @Param('key') key: string) {
    const def = DEFAULT_EMAIL_TEMPLATES.find((d) => d.key === key);
    if (!def) throw new NotFoundException('Pas de modèle par défaut pour cette clé');
    return this.prisma.emailTemplate.upsert({
      where: { tenantId_key: { tenantId, key } },
      create: { tenantId, key, subject: def.subject, html: def.html, push: def.push ?? {} },
      update: { subject: def.subject, html: def.html, push: def.push ?? {}, isActive: true },
    });
  }

  /** Aperçu en direct pendant l'édition (données fictives) */
  @HttpCode(200)
  @Post(':key/preview')
  preview(@TenantId() tenantId: string, @Param('key') key: string, @Body() dto: PreviewTemplateDto) {
    return this.templates.preview(tenantId, key, dto.locale ?? 'fr', dto);
  }

  /** Envoie un e-mail de test à l'administratrice connectée */
  @HttpCode(200)
  @Post(':key/test')
  async test(@TenantId() tenantId: string, @Param('key') key: string, @CurrentUser() user: AuthUser, @Body() dto: PreviewTemplateDto) {
    await this.notifications.notify(tenantId, key, { email: user.email, locale: dto.locale }, this.templates.sampleData(dto.locale ?? 'fr'), {
      push: false,
      category: 'system',
    });
    return { sentTo: user.email };
  }
}
