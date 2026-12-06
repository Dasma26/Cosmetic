import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsEmail, IsIn, IsObject, IsOptional, IsString, Length, Matches, MaxLength, ValidateNested } from 'class-validator';
import { PaginationQuery } from '../../common/dto/common.dto';

const PHONE = /^[+\d][\d\s().-]{5,19}$/;

export class UpdateProfileDto {
  @IsOptional() @IsIn(['Mme', 'M.', 'Mx']) civility?: string;
  @IsOptional() @IsString() @Length(1, 80) firstName?: string;
  @IsOptional() @IsString() @Length(1, 80) lastName?: string;
  @IsOptional() @Matches(PHONE, { message: 'Numéro de téléphone invalide' }) phone?: string;
  @IsOptional() @Matches(/^[a-z]{2}$/) locale?: string;
  @IsOptional() @IsIn(['light', 'dark', 'system']) theme?: string;
  @IsOptional() @IsBoolean() marketingConsent?: boolean;
}

class ChannelPrefDto {
  @IsOptional() @IsBoolean() email?: boolean;
  @IsOptional() @IsBoolean() push?: boolean;
}

export class NotificationPrefsDto {
  @IsOptional() @ValidateNested() @Type(() => ChannelPrefDto) orders?: ChannelPrefDto;
  @IsOptional() @ValidateNested() @Type(() => ChannelPrefDto) appointments?: ChannelPrefDto;
  @IsOptional() @ValidateNested() @Type(() => ChannelPrefDto) stock?: ChannelPrefDto;
  @IsOptional() @ValidateNested() @Type(() => ChannelPrefDto) marketing?: ChannelPrefDto;
}

export class DeleteAccountDto {
  /** Obligatoire si le compte possède un mot de passe */
  @IsOptional() @IsString() password?: string;
}

// ─── Admin ──────────────────────────────────────────────────────────────────

export class CustomerQuery extends PaginationQuery {
  @IsOptional() @Transform(({ value }) => value === 'true' || value === true) @IsBoolean() marketing?: boolean;
  @IsOptional() @Transform(({ value }) => value === 'true' || value === true) @IsBoolean() withOrders?: boolean;
  @IsOptional() @IsIn(['recent', 'name', 'spent', 'orders']) sort?: 'recent' | 'name' | 'spent' | 'orders';
}

export class CustomerNotesDto {
  @IsString() @MaxLength(4000) adminNotes!: string;
}

export class InviteStaffDto {
  @IsEmail() email!: string;
  @IsOptional() @IsString() @MaxLength(80) firstName?: string;
  @IsOptional() @IsString() @MaxLength(80) lastName?: string;
  @IsIn(['ADMIN', 'STAFF']) role!: 'ADMIN' | 'STAFF';
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) permissions?: string[];
}

export class UpdateStaffDto {
  @IsOptional() @IsIn(['ADMIN', 'STAFF']) role?: 'ADMIN' | 'STAFF';
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) permissions?: string[];
  @IsOptional() @IsBoolean() active?: boolean;
}

export class PrefsPayload {
  @IsObject() prefs!: NotificationPrefsDto;
}
