import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsDateString, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';
import { CurrentUser, RequirePermission, Roles, TenantId } from '../../common/decorators';
import { PaginationQuery } from '../../common/dto/common.dto';
import type { AuthUser } from '../../common/types';
import { CampaignsService } from './campaigns.service';

class CampaignDto {
  @IsOptional() @IsString() @MaxLength(120) name?: string;
  @IsOptional() @IsObject() subject?: Record<string, string>;
  @IsOptional() @IsObject() html?: Record<string, string>;
}

class PreviewDto extends CampaignDto {
  @IsOptional() @IsString() locale?: string;
}

class ScheduleDto {
  @IsOptional() @IsDateString() scheduledAt?: string;
}

class CampaignQuery extends PaginationQuery {
  @IsOptional() @IsString() status?: string;
}

@ApiTags('Admin · Campagnes newsletter')
@Roles('ADMIN', 'STAFF')
@RequirePermission('marketing')
@Controller('admin/newsletter/campaigns')
export class CampaignsController {
  constructor(private readonly campaigns: CampaignsService) {}

  @Get()
  list(@TenantId() tenantId: string, @Query() q: CampaignQuery) {
    return this.campaigns.list(tenantId, q);
  }

  @Get('audience')
  audience(@TenantId() tenantId: string) {
    return this.campaigns.audience(tenantId);
  }

  @Post('preview')
  @HttpCode(200)
  previewDraft(@TenantId() tenantId: string, @Body() dto: PreviewDto) {
    return this.campaigns.preview(tenantId, null, dto.locale ?? 'fr', dto);
  }

  @Get(':id')
  get(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.campaigns.get(tenantId, id);
  }

  @Post()
  create(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Body() dto: CampaignDto) {
    return this.campaigns.create(tenantId, user.id, dto);
  }

  @Patch(':id')
  update(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: CampaignDto) {
    return this.campaigns.update(tenantId, id, dto);
  }

  @Delete(':id')
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.campaigns.remove(tenantId, id);
  }

  @Post(':id/duplicate')
  duplicate(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.campaigns.duplicate(tenantId, user.id, id);
  }

  @Post(':id/preview')
  @HttpCode(200)
  preview(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: PreviewDto) {
    return this.campaigns.preview(tenantId, id, dto.locale ?? 'fr', dto);
  }

  /** Envoie un exemplaire à l'adresse de la personne connectée */
  @Post(':id/test')
  @HttpCode(200)
  test(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: PreviewDto) {
    return this.campaigns.sendTest(tenantId, id, user.email, dto.locale ?? 'fr', dto);
  }

  @Post(':id/send')
  @HttpCode(200)
  send(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: ScheduleDto) {
    return this.campaigns.schedule(tenantId, id, dto.scheduledAt);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.campaigns.cancel(tenantId, id);
  }
}
