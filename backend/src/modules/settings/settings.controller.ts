import { Body, Controller, Get, Param, Patch, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsObject, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { RequirePermission, Roles, TenantId } from '../../common/decorators';
import { SettingsService } from './settings.service';

class GeneralDto {
  @IsOptional() @IsString() @MaxLength(120) name?: string;
  @IsOptional() @Matches(/^[a-z]{2}$/) defaultLocale?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) locales?: string[];
  @IsOptional() @IsString() timezone?: string;
}

class ModulesDto {
  @IsObject() modules!: Record<string, boolean>;
}

/**
 * Réglages de la boutique, section par section :
 * branding · theme · shop · checkout · booking · tax · notifications · vacation · seo
 */
@ApiTags('Admin · Réglages')
@Roles('ADMIN', 'STAFF')
@RequirePermission('settings')
@Controller('admin/settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  all(@TenantId() tenantId: string) {
    return this.settings.getAll(tenantId);
  }

  @Get('status')
  status(@TenantId() tenantId: string) {
    return this.settings.status(tenantId);
  }

  @Roles('ADMIN')
  @Patch('general')
  general(@TenantId() tenantId: string, @Body() dto: GeneralDto) {
    return this.settings.updateGeneral(tenantId, dto);
  }

  @Roles('ADMIN')
  @Put('modules')
  modules(@TenantId() tenantId: string, @Body() dto: ModulesDto) {
    return this.settings.updateModules(tenantId, dto.modules);
  }

  @Patch(':section')
  section(@TenantId() tenantId: string, @Param('section') section: string, @Body() body: Record<string, unknown>) {
    return this.settings.updateSection(tenantId, section, body);
  }

  @Post(':section/reset')
  reset(@TenantId() tenantId: string, @Param('section') section: string) {
    return this.settings.resetSection(tenantId, section);
  }
}
