import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Tenant } from '@prisma/client';
import type { Response } from 'express';
import { CurrentTenant, Locale, Public, RequirePermission, Roles, TenantId } from '../../common/decorators';
import { ReorderDto } from '../../common/dto/common.dto';
import { parseFormat, sendExport } from '../../common/utils/export-file';
import { ContentService } from './content.service';
import {
  BLOCK_TYPES,
  BannerDto,
  ContactDto,
  ContactQuery,
  ContactStatusDto,
  FaqDto,
  GalleryItemDto,
  GalleryQuery,
  MenuDto,
  PageDto,
  PageQuery,
  SubscribeDto,
  SubscriberQuery,
} from './content.dto';
import { PartialType } from '@nestjs/swagger';

class UpdatePageDto extends PartialType(PageDto) {}
class UpdateFaqDto extends PartialType(FaqDto) {}
class UpdateBannerDto extends PartialType(BannerDto) {}
class UpdateGalleryItemDto extends PartialType(GalleryItemDto) {}

// ─── Public ─────────────────────────────────────────────────────────────────

@ApiTags('Site')
@Public()
@Controller('site')
export class SiteController {
  constructor(private readonly content: ContentService) {}

  /** Configuration complète du site / de l'application : thème, logo, menus, bandeau, langues, modules */
  @Get('config')
  config(@CurrentTenant() tenant: Tenant, @Locale() locale: string) {
    return this.content.siteConfig(tenant, locale);
  }

  @Get('home')
  home(@CurrentTenant() tenant: Tenant, @Locale() locale: string) {
    return this.content.home(tenant, locale);
  }

  @Get('pages/:slug')
  page(@CurrentTenant() tenant: Tenant, @Locale() locale: string, @Param('slug') slug: string) {
    return this.content.page(tenant, slug, locale);
  }

  @Get('faq')
  async faq(@CurrentTenant() tenant: Tenant, @Locale() locale: string, @Query('category') category?: string) {
    return this.content.localize(await this.content.faqs(tenant, category), locale, tenant.locales);
  }

  @Get('gallery')
  async gallery(@CurrentTenant() tenant: Tenant, @Locale() locale: string, @Query() q: GalleryQuery) {
    return this.content.localize(await this.content.gallery(tenant, q), locale, tenant.locales);
  }

  @Get('sitemap')
  sitemap(@CurrentTenant() tenant: Tenant) {
    return this.content.sitemap(tenant);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('contact')
  @HttpCode(200)
  contact(@CurrentTenant() tenant: Tenant, @Body() dto: ContactDto) {
    return this.content.submitContact(tenant, dto);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('newsletter')
  @HttpCode(200)
  subscribe(@CurrentTenant() tenant: Tenant, @Body() dto: SubscribeDto, @Locale() locale: string) {
    return this.content.subscribe(tenant, dto.email, dto.locale ?? locale, dto.website);
  }

  /** Lien du e-mail de confirmation : active l'inscription puis renvoie vers le site */
  @Get('newsletter/confirm')
  async confirm(@Query('token') token: string, @Res() res: Response) {
    res.redirect(302, await this.content.confirmSubscription(token));
  }

  @Get('newsletter/unsubscribe')
  async unsubscribe(@Query('token') token: string, @Res() res: Response) {
    res.redirect(302, await this.content.unsubscribe(token));
  }
}

// ─── Admin : contenu du site ────────────────────────────────────────────────

@ApiTags('Admin · Contenu')
@Roles('ADMIN', 'STAFF')
@RequirePermission('content')
@Controller('admin/content')
export class AdminContentController {
  constructor(private readonly content: ContentService) {}

  /** Types de blocs proposés par le constructeur de pages */
  @Get('block-types')
  blockTypes() {
    return BLOCK_TYPES;
  }

  // Pages
  @Get('pages')
  pages(@CurrentTenant() tenant: Tenant, @Query() q: PageQuery) {
    return this.content.listPages(tenant, q);
  }

  @Get('pages/:id')
  page(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.content.getPage(tenantId, id);
  }

  @Post('pages')
  createPage(@CurrentTenant() tenant: Tenant, @Body() dto: PageDto) {
    return this.content.createPage(tenant, dto);
  }

  @Patch('pages/:id')
  updatePage(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: UpdatePageDto) {
    return this.content.updatePage(tenantId, id, dto);
  }

  @Delete('pages/:id')
  removePage(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.content.removePage(tenantId, id);
  }

  // Menus
  @Get('menus')
  menus(@TenantId() tenantId: string) {
    return this.content.getMenus(tenantId);
  }

  @Put('menus/:key')
  setMenu(@TenantId() tenantId: string, @Param('key') key: string, @Body() dto: MenuDto) {
    return this.content.setMenu(tenantId, key, dto);
  }

  // FAQ
  @Get('faq')
  faqs(@TenantId() tenantId: string) {
    return this.content.listFaqs(tenantId);
  }

  @Post('faq')
  createFaq(@TenantId() tenantId: string, @Body() dto: FaqDto) {
    return this.content.createFaq(tenantId, dto);
  }

  @Put('faq/reorder')
  reorderFaq(@TenantId() tenantId: string, @Body() dto: ReorderDto) {
    return this.content.reorderFaqs(tenantId, dto.ids);
  }

  @Patch('faq/:id')
  updateFaq(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: UpdateFaqDto) {
    return this.content.updateFaq(tenantId, id, dto);
  }

  @Delete('faq/:id')
  removeFaq(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.content.removeFaq(tenantId, id);
  }

  // Bandeaux d'annonce
  @Get('banners')
  banners(@TenantId() tenantId: string) {
    return this.content.listBanners(tenantId);
  }

  @Post('banners')
  createBanner(@TenantId() tenantId: string, @Body() dto: BannerDto) {
    return this.content.createBanner(tenantId, dto);
  }

  @Patch('banners/:id')
  updateBanner(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: UpdateBannerDto) {
    return this.content.updateBanner(tenantId, id, dto);
  }

  @Delete('banners/:id')
  removeBanner(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.content.removeBanner(tenantId, id);
  }

  // Galerie (réalisations, cadres)
  @Get('gallery')
  gallery(@TenantId() tenantId: string) {
    return this.content.adminGallery(tenantId);
  }

  @Post('gallery')
  addGallery(@TenantId() tenantId: string, @Body() dto: GalleryItemDto) {
    return this.content.addGalleryItem(tenantId, dto);
  }

  @Put('gallery/reorder')
  reorderGallery(@TenantId() tenantId: string, @Body() dto: ReorderDto) {
    return this.content.reorderGallery(tenantId, dto.ids);
  }

  @Patch('gallery/:id')
  updateGallery(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: UpdateGalleryItemDto) {
    return this.content.updateGalleryItem(tenantId, id, dto);
  }

  @Delete('gallery/:id')
  removeGallery(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.content.removeGalleryItem(tenantId, id);
  }
}

// ─── Admin : messages de contact ────────────────────────────────────────────

@ApiTags('Admin · Messages')
@Roles('ADMIN', 'STAFF')
@RequirePermission('customers')
@Controller('admin/messages')
export class AdminMessagesController {
  constructor(private readonly content: ContentService) {}

  @Get()
  list(@TenantId() tenantId: string, @Query() q: ContactQuery) {
    return this.content.listContacts(tenantId, q);
  }

  @Patch(':id/status')
  status(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: ContactStatusDto) {
    return this.content.setContactStatus(tenantId, id, dto.status);
  }

  @Delete(':id')
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.content.removeContact(tenantId, id);
  }
}

// ─── Admin : newsletter ─────────────────────────────────────────────────────

@ApiTags('Admin · Newsletter')
@Roles('ADMIN', 'STAFF')
@RequirePermission('marketing')
@Controller('admin/newsletter')
export class AdminNewsletterController {
  constructor(private readonly content: ContentService) {}

  @Get('subscribers')
  list(@TenantId() tenantId: string, @Query() q: SubscriberQuery) {
    return this.content.listSubscribers(tenantId, q);
  }

  @Get('subscribers/export')
  async exportCsv(@CurrentTenant() tenant: Tenant, @Query('format') format: string | undefined, @Res({ passthrough: true }) res: Response) {
    return sendExport(res, await this.content.exportSubscribers(tenant.id), parseFormat(format), 'abonnes-newsletter', { shop: tenant.name });
  }

  @Delete('subscribers/:id')
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.content.removeSubscriber(tenantId, id);
  }
}
