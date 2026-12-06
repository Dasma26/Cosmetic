import { IsBoolean, IsIn, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';

/** Adresse complète : civilité, prénom, nom, lignes 1 et 2, code postal, ville, pays, téléphone, consignes */
export class AddressDto {
  @IsOptional() @IsIn(['Mme', 'M.', 'Mx']) civility?: string;
  @IsString() @Length(1, 80) firstName!: string;
  @IsString() @Length(1, 80) lastName!: string;
  @IsOptional() @IsString() @MaxLength(120) company?: string;
  @IsString() @Length(3, 160) line1!: string;
  @IsOptional() @IsString() @MaxLength(160) line2?: string;
  @IsString() @Length(2, 12) postalCode!: string;
  @IsString() @Length(1, 100) city!: string;
  @IsOptional() @IsString() @MaxLength(100) region?: string;
  /** Code pays ISO 3166-1 alpha-2 */
  @IsString() @Matches(/^[A-Za-z]{2}$/, { message: 'Code pays à 2 lettres (FR, BE…)' }) country!: string;
  @IsString() @Matches(/^[+\d][\d\s().-]{5,19}$/, { message: 'Numéro de téléphone invalide' }) phone!: string;
  @IsOptional() @IsString() @MaxLength(300) instructions?: string;
}

export class SavedAddressDto extends AddressDto {
  @IsOptional() @IsString() @MaxLength(40) label?: string;
  @IsOptional() @IsBoolean() isDefaultShipping?: boolean;
  @IsOptional() @IsBoolean() isDefaultBilling?: boolean;
}

/** Contrôle complémentaire : un code postal français compte 5 chiffres */
export function validatePostalCode(country: string, postalCode: string): string | null {
  if (country.toUpperCase() === 'FR' && !/^\d{5}$/.test(postalCode.trim())) return 'Un code postal français comporte 5 chiffres';
  return null;
}

export function normalizeAddress<T extends AddressDto>(a: T) {
  return {
    civility: a.civility ?? null,
    firstName: a.firstName.trim(),
    lastName: a.lastName.trim(),
    company: a.company?.trim() || null,
    line1: a.line1.trim(),
    line2: a.line2?.trim() || null,
    postalCode: a.postalCode.trim(),
    city: a.city.trim(),
    region: a.region?.trim() || null,
    country: a.country.toUpperCase(),
    phone: a.phone.trim(),
    instructions: a.instructions?.trim() || null,
  };
}
