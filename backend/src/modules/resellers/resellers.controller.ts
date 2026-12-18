import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Tenant } from '@prisma/client';
import type { Response } from 'express';
import { CurrentTenant, CurrentUser, Locale, Public, RequirePermission, Roles, TenantId } from '../../common/decorators';
import type { AuthUser } from '../../common/types';
import { AdminCreateDto, AdminUpdateDto, ApplyDto, BulkCartDto, CompanyDto, DecisionDto, LocatorDto, MarginsUpdateDto, ResellerQuery } from './reseller.dto';
import { ResellersService } from './resellers.service';

function download(res: Response, file: { body: Buffer; type: string; filename: string }) {
  res.setHeader('Content-Type', file.type);
  res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.end(file.body);
}

@ApiTags('Revendeurs')
@Public()
@Controller('reseller')
export class ResellerPublicController {
  constructor(private readonly resellers: ResellersService) {}

  @Get('program')
  program(@TenantId() tenantId: string) {
    return this.resellers.program(tenantId);
  }

  /** Une personne connectée envoie sa demande avec son compte (l'authentification reste facultative) */
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('apply')
  @HttpCode(200)
  apply(@CurrentTenant() tenant: Tenant, @CurrentUser() user: AuthUser | undefined, @Body() dto: ApplyDto) {
    return this.resellers.apply(tenant, user, dto);
  }

  @Get('locator')
  locator(@TenantId() tenantId: string) {
    return this.resellers.locator(tenantId);
  }
}

@ApiTags('Compte · Revendeur')
@Controller('account/reseller')
export class ResellerAccountController {
  constructor(private readonly resellers: ResellersService) {}

  @Get()
  me(@TenantId() tenantId: string, @CurrentUser() user: AuthUser) {
    return this.resellers.me(tenantId, user.id);
  }

  @Post('terms')
  @HttpCode(200)
  terms(@TenantId() tenantId: string, @CurrentUser() user: AuthUser) {
    return this.resellers.acceptTerms(tenantId, user.id);
  }

  @Patch('company')
  company(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Body() dto: CompanyDto) {
    return this.resellers.updateCompany(tenantId, user.id, dto);
  }

  @Patch('locator')
  locator(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Body() dto: LocatorDto) {
    return this.resellers.updateLocator(tenantId, user.id, dto);
  }

  @Get('prices')
  prices(@TenantId() tenantId: string, @CurrentUser() user: AuthUser) {
    return this.resellers.prices(tenantId, user.id);
  }

  @Get('catalogue')
  catalogue(@TenantId() tenantId: string, @CurrentUser() user: AuthUser) {
    return this.resellers.catalogue(tenantId, user.id);
  }

  @Get('preview')
  preview(@TenantId() tenantId: string, @CurrentUser() user: AuthUser) {
    return this.resellers.preview(tenantId, user.id);
  }

  @Post('cart')
  @HttpCode(200)
  addToCart(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Body() dto: BulkCartDto) {
    return this.resellers.addToCart(tenantId, user.id, dto);
  }

  @Get('orders')
  orders(@TenantId() tenantId: string, @CurrentUser() user: AuthUser) {
    return this.resellers.orders(tenantId, user.id);
  }

  @Post('orders/:id/reorder')
  @HttpCode(200)
  reorder(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.resellers.reorder(tenantId, user.id, id);
  }

  @Get('photos/:mediaId')
  async photo(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Param('mediaId') mediaId: string, @Res() res: Response) {
    download(res, await this.resellers.photo(tenantId, user.id, mediaId));
  }

  @Get('products/:id/sheet')
  async sheet(@CurrentTenant() tenant: Tenant, @CurrentUser() user: AuthUser, @Locale() locale: string, @Param('id') id: string, @Res() res: Response) {
    download(res, await this.resellers.sheet(tenant, user.id, id, locale));
  }
}

@ApiTags('Admin · Revendeurs')
@Roles('ADMIN', 'STAFF')
@RequirePermission('customers')
@Controller('admin/resellers')
export class ResellerAdminController {
  constructor(private readonly resellers: ResellersService) {}

  @Get('summary')
  summary(@TenantId() tenantId: string) {
    return this.resellers.summary(tenantId);
  }

  @Get('rules')
  rules(@TenantId() tenantId: string) {
    return this.resellers.program(tenantId);
  }

  /** Coûts de revient : réservés à l'administratrice */
  @Roles('ADMIN')
  @Get('margins')
  margins(@TenantId() tenantId: string) {
    return this.resellers.margins(tenantId);
  }

  /** Modification groupée des prix vendeur et coûts de revient (déclarée avant « :id ») */
  @Roles('ADMIN')
  @Patch('margins')
  updateMargins(@TenantId() tenantId: string, @Body() dto: MarginsUpdateDto) {
    return this.resellers.updateMargins(tenantId, dto);
  }

  @Get()
  list(@TenantId() tenantId: string, @Query() query: ResellerQuery) {
    return this.resellers.list(tenantId, query);
  }

  @Get(':id')
  detail(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.resellers.detail(tenantId, id);
  }

  @Post()
  create(@CurrentTenant() tenant: Tenant, @Body() dto: AdminCreateDto) {
    return this.resellers.create(tenant, dto);
  }

  @Patch(':id')
  update(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: AdminUpdateDto) {
    return this.resellers.update(tenantId, id, dto);
  }

  @Post(':id/approve')
  @HttpCode(200)
  approve(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.resellers.approve(tenantId, id);
  }

  @Post(':id/resend')
  @HttpCode(200)
  resend(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.resellers.resendAccess(tenantId, id);
  }

  /** Lien à transmettre soi-même (administratrice seulement : il donne accès au compte) */
  @Post(':id/access-link')
  @Roles('ADMIN')
  @HttpCode(200)
  accessLink(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.resellers.accessLinkFor(tenantId, id);
  }

  @Post(':id/reject')
  @HttpCode(200)
  reject(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: DecisionDto) {
    return this.resellers.reject(tenantId, id, dto.reason);
  }

  @Post(':id/suspend')
  @HttpCode(200)
  suspend(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: DecisionDto) {
    return this.resellers.suspend(tenantId, id, dto.reason);
  }

  @Post(':id/reactivate')
  @HttpCode(200)
  reactivate(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.resellers.reactivate(tenantId, id);
  }

  @Delete(':id')
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.resellers.remove(tenantId, id);
  }
}
