import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmptyObject,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

const toArray = ({ value }: { value: unknown }) =>
  value == null || value === '' ? undefined : Array.isArray(value) ? value : String(value).split(',').filter(Boolean);

export const FRAMES = ['ARCH', 'ROUNDED', 'CIRCLE', 'OFFSET_BORDER', 'POLAROID', 'BLUSH_LEAVES', 'NONE'];

// ─── Catégories ─────────────────────────────────────────────────────────────

export class CategoryDto {
  @IsNotEmptyObject() name!: Record<string, string>;
  @IsOptional() @IsString() slug?: string;
  @IsOptional() @IsString() parentId?: string | null;
  @IsOptional() @IsObject() description?: Record<string, string>;
  @IsOptional() @IsString() imageUrl?: string | null;
  @IsOptional() @IsInt() position?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsObject() seo?: Record<string, unknown>;
}

// ─── Produits ───────────────────────────────────────────────────────────────

export class VariantDto {
  /** Absent = nouvelle variante */
  @IsOptional() @IsString() id?: string;
  @IsString() @MaxLength(64) sku!: string;
  @IsOptional() @IsObject() name?: Record<string, string>;
  @IsOptional() @IsString() volume?: string;
  @IsInt() @Min(0) priceCents!: number;
  @IsOptional() @IsInt() @Min(0) compareAtCents?: number | null;
  @IsOptional() @IsInt() @Min(0) costCents?: number | null;
  /** Prix vendeur unique (revendeurs validés) ; vide : pas de prix vendeur pour cette contenance */
  @IsOptional() @IsInt() @Min(1) resellerPriceCents?: number | null;
  @IsOptional() @IsInt() stock?: number;
  @IsOptional() @IsInt() @Min(0) lowStockThreshold?: number;
  @IsOptional() @IsInt() @Min(0) weightGrams?: number;
  @IsOptional() @IsString() barcode?: string;
  @IsOptional() @IsString() batchNumber?: string;
  @IsOptional() @IsBoolean() isDefault?: boolean;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class ProductImageDto {
  @IsString() mediaId!: string;
  @IsOptional() @IsIn(FRAMES) frame?: string;
}

export class KitItemDto {
  @IsString() variantId!: string;
  @IsInt() @Min(1) quantity!: number;
}

export class ProductDto {
  @IsNotEmptyObject() name!: Record<string, string>;
  @IsOptional() @IsString() slug?: string;
  @IsOptional() @IsIn(['SIMPLE', 'KIT']) type?: 'SIMPLE' | 'KIT';
  @IsOptional() @IsIn(['DRAFT', 'PUBLISHED', 'SCHEDULED', 'ARCHIVED']) status?: 'DRAFT' | 'PUBLISHED' | 'SCHEDULED' | 'ARCHIVED';
  @IsOptional() @IsDateString() publishAt?: string | null;
  @IsOptional() @IsObject() subtitle?: Record<string, string>;
  @IsOptional() @IsObject() shortDescription?: Record<string, string>;
  @IsOptional() @IsObject() description?: Record<string, string>;
  @IsOptional() @IsObject() benefits?: Record<string, string>;
  @IsOptional() @IsObject() usage?: Record<string, string>;
  @IsOptional() @IsObject() precautions?: Record<string, string>;
  @IsOptional() @IsString() inci?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) hairTypes?: string[];
  @IsOptional() @IsArray() @IsString({ each: true }) benefitTags?: string[];
  @IsOptional() @IsArray() @IsString({ each: true }) labels?: string[];
  @IsOptional() @IsArray() @IsString({ each: true }) badges?: string[];
  @IsOptional() @IsBoolean() isFeatured?: boolean;
  @IsOptional() @IsInt() position?: number;
  @IsOptional() @IsObject() seo?: Record<string, unknown>;
  @IsOptional() @IsObject() cosmetic?: Record<string, unknown>;
  @IsOptional() @IsArray() @IsString({ each: true }) categoryIds?: string[];
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => VariantDto) variants?: VariantDto[];
  @IsOptional() @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => ProductImageDto) images?: ProductImageDto[];
  @IsOptional() @IsArray() @IsString({ each: true }) relatedIds?: string[];
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => KitItemDto) kitItems?: KitItemDto[];
}

export class StockAdjustDto {
  /** Variation (+10 réassort, -2 casse…) */
  @IsInt() delta!: number;
  @IsOptional() @IsString() note?: string;
}

export class BulkStatusDto {
  @IsArray() @IsString({ each: true }) ids!: string[];
  @IsIn(['DRAFT', 'PUBLISHED', 'ARCHIVED']) status!: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
}

// ─── Requêtes publiques ─────────────────────────────────────────────────────

export class ProductQuery {
  @IsOptional() @IsString() q?: string;
  @IsOptional() @IsString() category?: string;
  @IsOptional() @Transform(toArray) @IsArray() hairTypes?: string[];
  @IsOptional() @Transform(toArray) @IsArray() benefits?: string[];
  @IsOptional() @Transform(toArray) @IsArray() labels?: string[];
  @IsOptional() @Type(() => Number) @IsInt() minPrice?: number;
  @IsOptional() @Type(() => Number) @IsInt() maxPrice?: number;
  @IsOptional() @Transform(({ value }) => value === 'true' || value === true) @IsBoolean() featured?: boolean;
  @IsOptional() @Transform(({ value }) => value === 'true' || value === true) @IsBoolean() inStock?: boolean;
  @IsOptional() @IsIn(['position', 'newest', 'price_asc', 'price_desc', 'bestsellers', 'rating']) sort?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}

export class AdminProductQuery extends ProductQuery {
  @IsOptional() @IsIn(['DRAFT', 'PUBLISHED', 'SCHEDULED', 'ARCHIVED']) status?: string;
  @IsOptional() @Transform(({ value }) => value === 'true' || value === true) @IsBoolean() lowStock?: boolean;
}

// ─── Avis, favoris, alertes ─────────────────────────────────────────────────

export class ReviewDto {
  @IsInt() @Min(1) @Max(5) rating!: number;
  @IsOptional() @IsString() @MaxLength(120) title?: string;
  @IsString() @MaxLength(3000) body!: string;
  /** Photos jointes (envoyées d'abord via POST /catalog/reviews/photos) */
  @IsOptional() @IsArray() @ArrayMaxSize(4) @Matches(/^(https?:\/\/|\/)/, { each: true, message: 'Adresse de photo invalide' }) mediaUrls?: string[];
}

export class ModerateReviewDto {
  @IsIn(['APPROVED', 'REJECTED', 'PENDING']) status!: 'APPROVED' | 'REJECTED' | 'PENDING';
  @IsOptional() @IsString() @MaxLength(2000) reply?: string;
  /** Permet de retirer une photo inappropriée sans refuser tout l'avis */
  @IsOptional() @IsArray() @ArrayMaxSize(4) @IsString({ each: true }) mediaUrls?: string[];
}

export class StockAlertDto {
  @IsEmail() email!: string;
  @IsOptional() @IsString() locale?: string;
}
