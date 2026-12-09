import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Res, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { Tenant } from '@prisma/client';
import { IsOptional, IsString } from 'class-validator';
import type { Response } from 'express';
import { PrismaService } from '../../prisma/prisma.service';
import { CurrentTenant, CurrentUser, Locale, Public, RequirePermission, Roles, TenantId } from '../../common/decorators';
import { PaginationQuery, ReorderDto } from '../../common/dto/common.dto';
import type { AuthUser } from '../../common/types';
import { parseFormat, sendExport } from '../../common/utils/export-file';
import {
  AdminProductQuery,
  BulkStatusDto,
  CategoryDto,
  ModerateReviewDto,
  ProductDto,
  ProductQuery,
  ReviewDto,
  StockAdjustDto,
  StockAlertDto,
} from './catalog.dto';
import { CategoriesService, ReviewsService } from './categories-reviews.service';
import { MediaService } from '../media/media.service';
import { ProductsService } from './products.service';

class ReviewsQuery extends PaginationQuery {
  @IsOptional() @IsString() status?: string;
}

// ─── Boutique publique ──────────────────────────────────────────────────────

@ApiTags('Boutique')
@Public()
@Controller('catalog')
export class CatalogController {
  constructor(
    private readonly products: ProductsService,
    private readonly categories: CategoriesService,
    private readonly reviews: ReviewsService,
  ) {}

  @Get('categories')
  categoriesTree(@TenantId() tenantId: string) {
    return this.categories.tree(tenantId);
  }

  @Get('products')
  list(@TenantId() tenantId: string, @Query() q: ProductQuery) {
    return this.products.listPublic(tenantId, q);
  }

  @Get('filters')
  facets(@TenantId() tenantId: string) {
    return this.products.facets(tenantId);
  }

  @Get('search')
  search(@TenantId() tenantId: string, @Query('q') q: string) {
    return this.products.instantSearch(tenantId, q);
  }

  @Get('products/:slug')
  detail(@TenantId() tenantId: string, @Param('slug') slug: string) {
    return this.products.getBySlug(tenantId, slug);
  }

  @Get('products/:id/reviews')
  productReviews(@TenantId() tenantId: string, @Param('id') id: string, @Query() q: PaginationQuery) {
    return this.reviews.listForProduct(tenantId, id, q.page, q.pageSize);
  }

  /** « Me prévenir du retour en stock » */
  @Post('variants/:id/stock-alert')
  stockAlert(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: StockAlertDto, @Locale() locale: string, @CurrentUser() user?: AuthUser) {
    return this.products.subscribeStockAlert(tenantId, id, dto.email, dto.locale ?? locale, user?.id);
  }
}

// ─── Espace cliente : avis & favoris ────────────────────────────────────────

@ApiTags('Compte · Avis & favoris')
@Controller()
export class CustomerCatalogController {
  constructor(
    private readonly reviews: ReviewsService,
    private readonly products: ProductsService,
    private readonly prisma: PrismaService,
    private readonly media: MediaService,
  ) {}

  /** Photos d'un avis — 4 maximum, 6 Mo chacune, traitées immédiatement */
  @ApiConsumes('multipart/form-data')
  @Post('catalog/reviews/photos')
  @UseInterceptors(FilesInterceptor('files', 4, { limits: { fileSize: 6 * 1024 * 1024 } }))
  async reviewPhotos(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @UploadedFiles() files: Express.Multer.File[]) {
    if (!files?.length) throw new BadRequestException('Aucune photo reçue');
    const items = await this.media.upload(tenantId, files, { folder: 'avis', userId: user.id, sync: true, maxBytes: 6 * 1024 * 1024, frame: 'ROUNDED' });
    return items.map((m) => ({ id: m.id, url: m.url }));
  }

  @Get('catalog/products/:id/my-review')
  myReview(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.reviews.eligibility(tenantId, user.id, id);
  }

  @Post('catalog/products/:id/reviews')
  review(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: ReviewDto) {
    return this.reviews.create(tenantId, user.id, id, dto);
  }

  @Get('account/wishlist')
  async wishlist(@TenantId() tenantId: string, @CurrentUser() user: AuthUser) {
    const items = await this.prisma.wishlistItem.findMany({
      where: { userId: user.id, product: this.products.visibleWhere(tenantId) },
      orderBy: { createdAt: 'desc' },
      include: {
        product: {
          include: {
            variants: { where: { isActive: true }, orderBy: { position: 'asc' } },
            images: { orderBy: { position: 'asc' }, take: 2, include: { media: true } },
          },
        },
      },
    });
    return items.map((i) => this.products.card(i.product));
  }

  @Get('account/wishlist/ids')
  async wishlistIds(@CurrentUser() user: AuthUser) {
    const rows = await this.prisma.wishlistItem.findMany({ where: { userId: user.id }, select: { productId: true } });
    return rows.map((r) => r.productId);
  }

  @Put('account/wishlist/:productId')
  async addWishlist(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Param('productId') productId: string) {
    const product = await this.prisma.product.findFirst({ where: { id: productId, tenantId }, select: { id: true } });
    if (!product) return { saved: false };
    await this.prisma.wishlistItem.upsert({
      where: { userId_productId: { userId: user.id, productId } },
      create: { userId: user.id, productId },
      update: {},
    });
    return { saved: true };
  }

  @Delete('account/wishlist/:productId')
  async removeWishlist(@CurrentUser() user: AuthUser, @Param('productId') productId: string) {
    await this.prisma.wishlistItem.deleteMany({ where: { userId: user.id, productId } });
    return { saved: false };
  }
}

// ─── Admin catalogue ────────────────────────────────────────────────────────

@ApiTags('Admin · Catalogue')
@Roles('ADMIN', 'STAFF')
@RequirePermission('catalog')
@Controller('admin')
export class AdminCatalogController {
  constructor(
    private readonly products: ProductsService,
    private readonly categories: CategoriesService,
    private readonly reviews: ReviewsService,
  ) {}

  // Catégories
  @Get('categories')
  categoryTree(@TenantId() tenantId: string) {
    return this.categories.tree(tenantId, true);
  }

  @Post('categories')
  createCategory(@TenantId() tenantId: string, @Body() dto: CategoryDto) {
    return this.categories.create(tenantId, dto);
  }

  @Put('categories/reorder')
  reorderCategories(@TenantId() tenantId: string, @Body() dto: ReorderDto) {
    return this.categories.reorder(tenantId, dto.ids);
  }

  @Patch('categories/:id')
  updateCategory(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: CategoryDto) {
    return this.categories.update(tenantId, id, dto);
  }

  @Delete('categories/:id')
  removeCategory(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.categories.remove(tenantId, id);
  }

  // Produits
  @Get('products')
  listProducts(@TenantId() tenantId: string, @Query() q: AdminProductQuery) {
    return this.products.listAdmin(tenantId, q);
  }

  /** Export du catalogue et des stocks : CSV (défaut) ou PDF (`?format=pdf`) */
  @Get('products/export')
  async exportProducts(@CurrentTenant() tenant: Tenant, @Query() q: AdminProductQuery, @Query('format') format: string | undefined, @Res({ passthrough: true }) res: Response) {
    return sendExport(res, await this.products.exportProducts(tenant.id, q), parseFormat(format), 'produits', { shop: tenant.name });
  }

  @Post('products')
  createProduct(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Body() dto: ProductDto) {
    return this.products.create(tenantId, dto, user.id);
  }

  @Put('products/reorder')
  reorderProducts(@TenantId() tenantId: string, @Body() dto: ReorderDto) {
    return this.products.reorder(tenantId, dto.ids);
  }

  @Patch('products/bulk-status')
  bulkStatus(@TenantId() tenantId: string, @Body() dto: BulkStatusDto) {
    return this.products.bulkStatus(tenantId, dto.ids, dto.status);
  }

  @Get('products/:id')
  getProduct(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.products.getAdmin(tenantId, id);
  }

  @Patch('products/:id')
  updateProduct(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: ProductDto) {
    return this.products.update(tenantId, id, dto, user.id);
  }

  /** Duplication d'une fiche en un clic */
  @Post('products/:id/duplicate')
  duplicate(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.products.duplicate(tenantId, id);
  }

  @Delete('products/:id')
  removeProduct(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.products.remove(tenantId, id);
  }

  @Post('variants/:id/stock')
  adjustStock(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: StockAdjustDto) {
    return this.products.adjustStock(tenantId, id, dto.delta, dto.note, user.id);
  }

  @Get('variants/:id/stock-movements')
  movements(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.products.stockMovements(tenantId, id);
  }

  // Avis
  @Get('reviews')
  listReviews(@TenantId() tenantId: string, @Query() q: ReviewsQuery) {
    return this.reviews.adminList(tenantId, q.status, q.page, q.pageSize);
  }

  @Patch('reviews/:id')
  moderate(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: ModerateReviewDto) {
    return this.reviews.moderate(tenantId, id, dto);
  }

  @Delete('reviews/:id')
  removeReview(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.reviews.remove(tenantId, id);
  }
}
