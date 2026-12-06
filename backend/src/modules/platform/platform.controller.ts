import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsBoolean, IsEmail, IsIn, IsObject, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { CurrentUser, NoTenant, Roles } from '../../common/decorators';
import { PaginationQuery } from '../../common/dto/common.dto';
import type { AuthUser } from '../../common/types';
import { PlatformService } from './platform.service';

class CreateTenantDto {
  @IsString() @MaxLength(120) name!: string;
  @IsOptional() @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/) @MaxLength(60) slug?: string;
  @IsEmail() ownerEmail!: string;
  @IsOptional() @IsString() @MaxLength(80) ownerFirstName?: string;
  @IsOptional() @IsString() @MaxLength(80) ownerLastName?: string;
  @IsOptional() @Matches(/^[a-z]{2}$/) defaultLocale?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) locales?: string[];
  @IsOptional() @Matches(/^[A-Za-z]{3}$/) currency?: string;
  @IsOptional() @IsString() timezone?: string;
  @IsOptional() @IsString() domain?: string;
  @IsOptional() @IsObject() modules?: Record<string, boolean>;
}

class UpdateTenantDto {
  @IsOptional() @IsString() @MaxLength(120) name?: string;
  @IsOptional() @IsIn(['ACTIVE', 'SUSPENDED', 'ONBOARDING']) status?: 'ACTIVE' | 'SUSPENDED' | 'ONBOARDING';
  @IsOptional() @IsObject() modules?: Record<string, boolean>;
  @IsOptional() @IsString() stripeAccountId?: string | null;
  @IsOptional() @Matches(/^[A-Za-z]{3}$/) currency?: string;
  @IsOptional() @IsString() timezone?: string;
}

class DomainDto {
  @IsString() domain!: string;
  @IsOptional() @IsBoolean() isPrimary?: boolean;
}

class TenantListQuery extends PaginationQuery {
  @IsOptional() @IsIn(['ACTIVE', 'SUSPENDED', 'ONBOARDING']) status?: string;
}

@ApiTags('Plateforme (super-admin)')
@Roles('SUPER_ADMIN')
@NoTenant()
@Controller('platform')
export class PlatformController {
  constructor(private readonly platform: PlatformService) {}

  @Get('stats')
  stats() {
    return this.platform.stats();
  }

  @Get('tenants')
  list(@Query() q: TenantListQuery) {
    return this.platform.list(q);
  }

  @Get('tenants/:id')
  get(@Param('id') id: string) {
    return this.platform.get(id);
  }

  @Post('tenants')
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateTenantDto) {
    return this.platform.create(dto, user.id);
  }

  @Patch('tenants/:id')
  update(@Param('id') id: string, @Body() dto: UpdateTenantDto) {
    return this.platform.update(id, dto);
  }

  @Post('tenants/:id/domains')
  addDomain(@Param('id') id: string, @Body() dto: DomainDto) {
    return this.platform.addDomain(id, dto.domain, dto.isPrimary);
  }

  @Post('tenants/:id/domains/:domainId/primary')
  @HttpCode(200)
  primary(@Param('id') id: string, @Param('domainId') domainId: string) {
    return this.platform.setPrimaryDomain(id, domainId);
  }

  @Delete('tenants/:id/domains/:domainId')
  removeDomain(@Param('id') id: string, @Param('domainId') domainId: string) {
    return this.platform.removeDomain(id, domainId);
  }
}
