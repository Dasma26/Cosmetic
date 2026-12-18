import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsEmail, IsIn, IsInt, IsOptional, IsString, Length, Matches, Max, MaxLength, Min, ValidateIf, ValidateNested } from 'class-validator';
import { PaginationQuery } from '../../common/dto/common.dto';

export const SALES_CHANNELS = ['SALON', 'SHOP', 'ONLINE', 'MARKET', 'HOME', 'OTHER'] as const;
export const RESELLER_STATUSES = ['PENDING', 'APPROVED', 'SUSPENDED', 'REJECTED'] as const;

const lower = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const PHONE = /^[+\d][\d\s().-]{5,19}$/;
const PHONE_MESSAGE = { message: 'Numéro de téléphone invalide' };
/** Lien complet en http(s), ou champ vidé */
const URL_OR_EMPTY = /^(https?:\/\/[^\s<>"']+)?$/i;

class CompanyFields {
  @Transform(trim) @IsString() @Length(2, 120) companyName!: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(30) siret?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(30) vatNumber?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(160) line1?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(12) postalCode?: string;
  @Transform(trim) @IsString() @Length(1, 100) city!: string;
  @IsOptional() @Matches(/^[A-Za-z]{2}$/, { message: 'Code pays à 2 lettres (FR, BE…)' }) country?: string;
  @Transform(trim) @IsString() @Matches(PHONE, PHONE_MESSAGE) phone!: string;
}

export class ApplyDto extends CompanyFields {
  @Transform(trim) @IsString() @Length(1, 80) firstName!: string;
  @Transform(trim) @IsString() @Length(1, 80) lastName!: string;
  /** Ignoré pour une personne connectée : l'adresse du compte est utilisée */
  @IsOptional() @Transform(lower) @IsEmail({}, { message: 'Adresse e-mail invalide' }) email?: string;
  @IsIn(SALES_CHANNELS) salesChannel!: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(120) volumeEstimate?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(2000) message?: string;
  @IsBoolean() acceptTerms!: boolean;
  @IsOptional() @IsIn(['fr', 'en']) locale?: string;
  /** Piège anti-robots : doit rester vide */
  @IsOptional() @IsString() faxNumber?: string;
}

export class CompanyDto extends CompanyFields {}

export class LocatorDto {
  @IsBoolean() showInLocator!: boolean;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(120) publicName?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(160) publicAddress?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(12) publicPostalCode?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) publicCity?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(20) publicPhone?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) @Matches(URL_OR_EMPTY, { message: 'Le site doit commencer par https://' }) website?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(60) instagram?: string;
}

class MarginLineDto {
  @IsString() @MaxLength(40) id!: string;
  /** Prix vendeur en centimes ; null = pas de prix vendeur (vendu au prix client) */
  @IsOptional() @IsInt() @Min(1) @Max(10_000_000) resellerPriceCents?: number | null;
  /** Coût de revient en centimes ; null = non renseigné */
  @IsOptional() @IsInt() @Min(0) @Max(10_000_000) costCents?: number | null;
}

/** Enregistrement groupé des prix vendeur et coûts de revient (vue « Prix vendeur et marge ») */
export class MarginsUpdateDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(500) @ValidateNested({ each: true }) @Type(() => MarginLineDto) items!: MarginLineDto[];
}

class CartLineDto {
  @IsString() @MaxLength(40) variantId!: string;
  @IsInt() @Min(1) @Max(999) quantity!: number;
}

export class BulkCartDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => CartLineDto) items!: CartLineDto[];
  /** true : le panier est remplacé par cette sélection ; false : les quantités s'ajoutent */
  @IsOptional() @IsBoolean() replace?: boolean;
}

export class ResellerQuery extends PaginationQuery {
  @IsOptional() @IsIn(RESELLER_STATUSES) status?: (typeof RESELLER_STATUSES)[number];
}

export class AdminCreateDto extends CompanyFields {
  @Transform(trim) @IsString() @Length(1, 80) firstName!: string;
  @Transform(trim) @IsString() @Length(1, 80) lastName!: string;
  @Transform(lower) @IsEmail({}, { message: 'Adresse e-mail invalide' }) email!: string;
  @IsOptional() @IsIn(SALES_CHANNELS) salesChannel?: string;
  @IsOptional() @IsIn(['fr', 'en']) locale?: string;
  @IsOptional() @IsString() @MaxLength(3000) adminNotes?: string;
  @IsOptional() @IsBoolean() approve?: boolean;
}

export class AdminUpdateDto extends CompanyFields {
  @Transform(trim) @IsString() @Length(1, 80) firstName!: string;
  @Transform(trim) @IsString() @Length(1, 80) lastName!: string;
  @IsOptional() @IsIn(SALES_CHANNELS) salesChannel?: string;
  @IsOptional() @IsString() @MaxLength(120) volumeEstimate?: string;
  @IsOptional() @IsString() @MaxLength(3000) adminNotes?: string;
  @IsOptional() @IsBoolean() showInLocator?: boolean;
}

export class DecisionDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(1000) reason?: string;
}
