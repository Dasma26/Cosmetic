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
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaginationQuery } from '../../common/dto/common.dto';

const toArray = ({ value }: { value: unknown }) => (value == null || value === '' ? undefined : Array.isArray(value) ? value : String(value).split(',').filter(Boolean));

// ─── Prestations ────────────────────────────────────────────────────────────

export class ServiceOptionDto {
  @IsOptional() @IsString() id?: string;
  /** longueur | rajouts | lavage | extra… */
  @IsOptional() @IsString() @MaxLength(40) group?: string;
  @IsNotEmptyObject() name!: Record<string, string>;
  @IsOptional() @IsInt() @Min(0) priceCents?: number;
  @IsOptional() @IsInt() @Min(0) extraMinutes?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class ServiceImageDto {
  @IsString() mediaId!: string;
  @IsOptional() @IsString() frame?: string;
}

export class ServiceDto {
  @IsNotEmptyObject() name!: Record<string, string>;
  @IsOptional() @IsString() slug?: string;
  @IsOptional() @IsObject() description?: Record<string, string>;
  /** Consignes avant rendez-vous (ex. cheveux lavés) */
  @IsOptional() @IsObject() instructions?: Record<string, string>;
  @IsInt() @Min(5) durationMinutes!: number;
  @IsOptional() @IsInt() @Min(0) bufferMinutes?: number;
  @IsInt() @Min(0) priceCents!: number;
  @IsOptional() @IsBoolean() priceFrom?: boolean;
  @IsOptional() @IsIn(['NONE', 'PERCENT', 'AMOUNT']) depositType?: 'NONE' | 'PERCENT' | 'AMOUNT';
  @IsOptional() @IsInt() @Min(0) depositValue?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsInt() position?: number;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => ServiceOptionDto) options?: ServiceOptionDto[];
  @IsOptional() @IsArray() @ArrayMaxSize(12) @ValidateNested({ each: true }) @Type(() => ServiceImageDto) images?: ServiceImageDto[];
}

// ─── Disponibilités ─────────────────────────────────────────────────────────

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export class RuleDto {
  @IsInt() @Min(1) @Max(7) weekday!: number;
  @Matches(HHMM, { message: 'Format HH:MM attendu' }) startTime!: string;
  @Matches(HHMM, { message: 'Format HH:MM attendu' }) endTime!: string;
  @IsOptional() @IsInt() @Min(1) @Max(20) capacity?: number;
}

export class ReplaceRulesDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => RuleDto) rules!: RuleDto[];
}

export class ExceptionDto {
  @IsIn(['CLOSED', 'OPEN', 'BLOCKED']) type!: 'CLOSED' | 'OPEN' | 'BLOCKED';
  @IsDateString() startAt!: string;
  @IsDateString() endAt!: string;
  @IsOptional() @IsInt() @Min(1) capacity?: number;
  @IsOptional() @IsString() @MaxLength(200) reason?: string;
}

// ─── Réservation ────────────────────────────────────────────────────────────

export class QuoteQuery {
  @IsString() serviceId!: string;
  @IsOptional() @Transform(toArray) @IsArray() optionIds?: string[];
}

export class MonthQuery extends QuoteQuery {
  /** AAAA-MM */
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/) month!: string;
}

export class DayQuery extends QuoteQuery {
  /** AAAA-MM-JJ */
  @Matches(/^\d{4}-\d{2}-\d{2}$/) date!: string;
}

export class CreateAppointmentDto {
  @IsString() serviceId!: string;
  @IsOptional() @IsArray() @IsString({ each: true }) optionIds?: string[];
  /** Début du créneau choisi (ISO 8601) */
  @IsDateString() startAt!: string;
  @IsOptional() @IsString() @MaxLength(1000) customerNotes?: string;
  /** URL des photos d'inspiration déjà envoyées (POST /booking/inspiration) */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(4)
  @IsUrl({ protocols: ['https', 'http'], require_protocol: true, require_tld: false }, { each: true, message: 'Photo d’inspiration invalide' })
  @MaxLength(500, { each: true })
  inspirationUrls?: string[];
  @IsOptional() @IsString() @MaxLength(30) phone?: string;
  @IsOptional() @IsString() locale?: string;
  @IsBoolean() acceptTerms!: boolean;
  /** Ancien client (application mobile) : régler la totalité dès maintenant */
  @IsOptional() @IsBoolean() payInFull?: boolean;
  /** Choix de la cliente : rien en ligne (payer sur place), un acompte du montant de son choix, ou la totalité */
  @IsOptional() @IsIn(['ON_SITE', 'DEPOSIT', 'FULL']) paymentChoice?: 'ON_SITE' | 'DEPOSIT' | 'FULL';
  /** Montant de l'acompte choisi (centimes) — par défaut l'acompte proposé par la boutique */
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) depositAmountCents?: number;
}

export class RescheduleDto {
  @IsDateString() startAt!: string;
}

export class CancelAppointmentDto {
  @IsOptional() @IsString() @MaxLength(300) reason?: string;
}

export class WaitlistDto {
  @IsString() serviceId!: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) date!: string;
  @IsEmail() email!: string;
  @IsOptional() @IsString() locale?: string;
}

// ─── Admin agenda ───────────────────────────────────────────────────────────

export class AgendaQuery extends PaginationQuery {
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @Transform(toArray) @IsArray() status?: string[];
  @IsOptional() @IsString() userId?: string;
}

export class AdminCreateAppointmentDto {
  @IsString() serviceId!: string;
  @IsOptional() @IsArray() @IsString({ each: true }) optionIds?: string[];
  @IsDateString() startAt!: string;
  @IsString() @MaxLength(120) customerName!: string;
  @IsOptional() @IsEmail() customerEmail?: string;
  @IsOptional() @IsString() @MaxLength(30) customerPhone?: string;
  @IsOptional() @IsIn(['PENDING', 'CONFIRMED']) status?: 'PENDING' | 'CONFIRMED';
  @IsOptional() @IsString() @MaxLength(1000) adminNotes?: string;
  /** Créer malgré un conflit d'horaire (surcharge manuelle) */
  @IsOptional() @IsBoolean() force?: boolean;
  @IsOptional() @IsBoolean() notifyCustomer?: boolean;
  @IsOptional() @IsString() locale?: string;
}

export class AdminMoveDto {
  @IsDateString() startAt!: string;
  @IsOptional() @IsBoolean() force?: boolean;
  @IsOptional() @IsBoolean() notifyCustomer?: boolean;
}

export const ON_SITE_METHODS = ['CASH', 'CARD', 'TRANSFER', 'OTHER'] as const;

export class AdminStatusDto {
  @IsIn(['CONFIRMED', 'COMPLETED', 'NO_SHOW']) status!: 'CONFIRMED' | 'COMPLETED' | 'NO_SHOW';
  /** « Réalisé » : montant encaissé au salon (par défaut : le solde restant) */
  @IsOptional() @IsInt() @Min(0) @Max(10_000_000) collectedCents?: number;
  @IsOptional() @IsIn(ON_SITE_METHODS) method?: (typeof ON_SITE_METHODS)[number];
}

export class OnSitePaymentDto {
  @IsInt() @Min(0) @Max(10_000_000) collectedCents!: number;
  @IsOptional() @IsIn(ON_SITE_METHODS) method?: (typeof ON_SITE_METHODS)[number];
}

export class AppointmentHistoryQuery extends AgendaQuery {
  @IsOptional() @IsIn(['all', 'upcoming', 'to-close', 'done', 'cancelled']) view?: 'all' | 'upcoming' | 'to-close' | 'done' | 'cancelled';
  @IsOptional() @IsString() serviceId?: string;
}

export class AdminDeclineDto {
  @IsOptional() @IsString() @MaxLength(300) reason?: string;
}

export class AdminCancelAppointmentDto extends AdminDeclineDto {
  @IsOptional() @IsBoolean() refundDeposit?: boolean;
  @IsOptional() @IsBoolean() notifyCustomer?: boolean;
}

export class AppointmentNotesDto {
  @IsString() @MaxLength(2000) adminNotes!: string;
}

/** Remboursement manuel d'un rendez-vous (montant en centimes ; absent = tout ce qui reste) */
export class AdminRefundAppointmentDto {
  @IsOptional() @IsInt() @Min(1) amountCents?: number;
}
