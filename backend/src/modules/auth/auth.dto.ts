import { IsBoolean, IsEmail, IsIn, IsObject, IsOptional, IsString, Length, Matches, MaxLength, MinLength } from 'class-validator';
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from '@simplewebauthn/server';
import { Transform } from 'class-transformer';

const lower = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);

export const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;
export const PASSWORD_MESSAGE = 'Le mot de passe doit contenir au moins 8 caractères, une majuscule, une minuscule et un chiffre';

export class RegisterDto {
  @Transform(lower)
  @IsEmail({}, { message: 'Adresse e-mail invalide' })
  email!: string;

  @Matches(PASSWORD_RULE, { message: PASSWORD_MESSAGE })
  password!: string;

  @IsString()
  @Length(1, 80)
  firstName!: string;

  @IsString()
  @Length(1, 80)
  lastName!: string;

  @IsOptional()
  @IsIn(['Mme', 'M.', 'Mx'])
  civility?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @IsOptional()
  @IsString()
  locale?: string;

  @IsOptional()
  @IsBoolean()
  marketingConsent?: boolean;

  /** Panier invité à rattacher au compte */
  @IsOptional()
  @IsString()
  cartToken?: string;
}

export class LoginDto {
  @Transform(lower)
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(1)
  password!: string;

  @IsOptional()
  @IsString()
  cartToken?: string;
}

export class GoogleLoginDto {
  @IsString()
  idToken!: string;

  @IsOptional()
  @IsString()
  cartToken?: string;

  @IsOptional()
  @IsString()
  locale?: string;
}

export class AppleLoginDto extends GoogleLoginDto {
  /** Transmis par Apple uniquement lors de la toute première autorisation */
  @IsOptional()
  @IsString()
  @MaxLength(80)
  firstName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  lastName?: string;
}

export class PasskeyRegisterDto {
  @IsString()
  challengeToken!: string;

  @IsObject()
  response!: RegistrationResponseJSON;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  name?: string;
}

export class PasskeyLoginDto {
  @IsString()
  challengeToken!: string;

  @IsObject()
  response!: AuthenticationResponseJSON;

  @IsOptional()
  @IsString()
  cartToken?: string;
}

export class PasskeyRenameDto {
  @IsString()
  @Length(1, 60)
  name!: string;
}

export class RefreshDto {
  @IsOptional()
  @IsString()
  refreshToken?: string;
}

export class TokenDto {
  @IsString()
  token!: string;
}

export class EmailDto {
  @Transform(lower)
  @IsEmail()
  email!: string;
}

export class ResetPasswordDto {
  @IsString()
  token!: string;

  @Matches(PASSWORD_RULE, { message: PASSWORD_MESSAGE })
  password!: string;
}

export class ChangePasswordDto {
  @IsString()
  currentPassword!: string;

  @Matches(PASSWORD_RULE, { message: PASSWORD_MESSAGE })
  newPassword!: string;
}

export class TwoFactorCodeDto {
  @IsString()
  @Length(6, 6)
  code!: string;
}

export class TwoFactorChallengeDto extends TwoFactorCodeDto {
  @IsString()
  challengeToken!: string;
}
