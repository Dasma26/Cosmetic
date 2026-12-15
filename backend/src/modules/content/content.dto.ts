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
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaginationQuery } from '../../common/dto/common.dto';

/** Types de blocs disponibles dans le constructeur de pages */
export const BLOCK_TYPES = [
  'hero',
  'benefits',
  'collection',
  'ritual',
  'services',
  'newsletter',
  'reassurance',
  'richText',
  'image',
  'gallery',
  'faq',
  'testimonials',
  'videos',
  'cta',
  'contact',
  'story',
] as const;

export class BlockDto {
  @IsString() @MaxLength(60) id!: string;
  @IsIn(BLOCK_TYPES as unknown as string[]) type!: (typeof BLOCK_TYPES)[number];
  @IsBoolean() visible!: boolean;
  @IsObject() data!: Record<string, unknown>;
}

export class PageDto {
  @IsOptional() @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, { message: 'Adresse invalide (lettres minuscules, chiffres et tirets)' }) @MaxLength(80) slug?: string;
  @IsOptional() @IsIn(['HOME', 'ABOUT', 'CONTACT', 'FAQ', 'LEGAL', 'CUSTOM']) type?: 'HOME' | 'ABOUT' | 'CONTACT' | 'FAQ' | 'LEGAL' | 'CUSTOM';
  @IsNotEmptyObject() title!: Record<string, string>;
  @IsOptional() @IsArray() @ArrayMaxSize(40) @ValidateNested({ each: true }) @Type(() => BlockDto) blocks?: BlockDto[];
  @IsOptional() @IsObject() seo?: Record<string, unknown>;
  @IsOptional() @IsIn(['DRAFT', 'PUBLISHED', 'SCHEDULED', 'ARCHIVED']) status?: 'DRAFT' | 'PUBLISHED' | 'SCHEDULED' | 'ARCHIVED';
  @IsOptional() @IsDateString() publishedAt?: string;
}

export class MenuItemDto {
  @IsNotEmptyObject() label!: Record<string, string>;
  @IsString() @MaxLength(300) href!: string;
  @IsOptional() @IsBoolean() external?: boolean;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => MenuItemDto) children?: MenuItemDto[];
}

export class MenuDto {
  @IsArray() @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => MenuItemDto) items!: MenuItemDto[];
}

export class FaqDto {
  @IsOptional() @IsString() @MaxLength(60) category?: string;
  @IsNotEmptyObject() question!: Record<string, string>;
  @IsNotEmptyObject() answer!: Record<string, string>;
  @IsOptional() @IsInt() position?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class BannerDto {
  @IsNotEmptyObject() text!: Record<string, string>;
  @IsOptional() @IsString() @MaxLength(300) link?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsDateString() startsAt?: string;
  @IsOptional() @IsDateString() endsAt?: string;
  @IsOptional() @IsInt() position?: number;
}

export class GalleryItemDto {
  @IsString() mediaId!: string;
  @IsOptional() @IsString() serviceId?: string;
  @IsOptional() @IsObject() caption?: Record<string, string>;
  @IsOptional() @IsIn(['ARCH', 'ROUNDED', 'CIRCLE', 'OFFSET_BORDER', 'POLAROID', 'BLUSH_LEAVES', 'NONE']) frame?: string;
  @IsOptional() @IsInt() position?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class ContactDto {
  @IsString() @MaxLength(120) name!: string;
  @IsEmail() email!: string;
  @IsOptional() @IsString() @MaxLength(30) phone?: string;
  @IsOptional() @IsString() @MaxLength(160) subject?: string;
  @IsString() @MaxLength(4000) message!: string;
  /** Champ piège anti-robots : doit rester vide */
  @IsOptional() @IsString() website?: string;
}

export class SubscribeDto {
  @IsEmail() email!: string;
  @IsOptional() @IsString() locale?: string;
  @IsOptional() @IsString() website?: string;
}

export class ContactStatusDto {
  @IsIn(['NEW', 'READ', 'ARCHIVED']) status!: 'NEW' | 'READ' | 'ARCHIVED';
}

export class ContactQuery extends PaginationQuery {
  @IsOptional() @IsIn(['NEW', 'READ', 'ARCHIVED']) status?: string;
}

export class SubscriberQuery extends PaginationQuery {
  @IsOptional() @IsIn(['PENDING', 'SUBSCRIBED', 'UNSUBSCRIBED']) status?: string;
}

export class PageQuery extends PaginationQuery {
  @IsOptional() @IsIn(['DRAFT', 'PUBLISHED', 'SCHEDULED', 'ARCHIVED']) status?: string;
}

export class GalleryQuery {
  @IsOptional() @IsString() serviceId?: string;
  @IsOptional() @Transform(({ value }) => (value ? Number(value) : undefined)) @IsInt() @Min(1) limit?: number;
}
