import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { AddressDto } from '../../common/dto/address.dto';
import { PaginationQuery } from '../../common/dto/common.dto';

export class CheckoutDto {
  /** Obligatoire pour un achat invité */
  @IsOptional() @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value)) @IsEmail() email?: string;

  /** Adresse du carnet d'adresses OU adresse saisie */
  @IsOptional() @IsString() shippingAddressId?: string;
  @IsOptional() @ValidateNested() @Type(() => AddressDto) shippingAddress?: AddressDto;

  @IsOptional() @IsBoolean() billingSameAsShipping?: boolean;
  @IsOptional() @IsString() billingAddressId?: string;
  @IsOptional() @ValidateNested() @Type(() => AddressDto) billingAddress?: AddressDto;

  @IsString() shippingRateId!: string;
  @IsOptional() @IsString() @MaxLength(500) customerNote?: string;
  @IsOptional() @IsString() locale?: string;
  /** Enregistrer l'adresse saisie dans le carnet (comptes connectés) */
  @IsOptional() @IsBoolean() saveAddress?: boolean;
  /** Acceptation des CGV (obligatoire) */
  @IsBoolean() acceptTerms!: boolean;
}

export class ShippingQuoteDto {
  @IsOptional() @IsString() addressId?: string;
  @IsOptional() @IsString() country?: string;
}

export class TrackQuery {
  @IsString() number!: string;
  @IsEmail() email!: string;
}

export class CancelOrderDto {
  @IsOptional() @IsString() @MaxLength(300) reason?: string;
}

export class ReturnRequestDto {
  @IsString() @MaxLength(1000) reason!: string;
  @IsOptional() @IsArray() @IsString({ each: true }) orderItemIds?: string[];
}

// ─── Admin ──────────────────────────────────────────────────────────────────

export class AdminOrderQuery extends PaginationQuery {
  @IsOptional() @IsString() status?: string;
  @IsOptional() @IsString() paymentStatus?: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @Transform(({ value }) => value === 'true' || value === true) @IsBoolean() toShip?: boolean;
}

export class ShipItemDto {
  @IsString() orderItemId!: string;
  @IsInt() @Min(1) quantity!: number;
}

/** Espace d'expédition : transporteur + numéro de suivi, le lien est construit automatiquement */
export class CreateShipmentDto {
  @IsString() carrierId!: string;
  @IsString() @MaxLength(80) trackingNumber!: string;
  /** Lien libre, pour le transporteur « Autre » */
  @IsOptional() @IsUrl({ require_tld: false }) trackingUrl?: string;
  /** Expédition partielle : vide = toute la commande restant à expédier */
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => ShipItemDto) items?: ShipItemDto[];
  @IsOptional() @IsString() @MaxLength(500) note?: string;
  /** Prévenir la cliente par e-mail et notification (coché par défaut) */
  @IsOptional() @IsBoolean() notifyCustomer?: boolean;
}

export class UpdateShipmentDto {
  @IsOptional() @IsString() carrierId?: string;
  @IsOptional() @IsString() @MaxLength(80) trackingNumber?: string;
  @IsOptional() @IsUrl({ require_tld: false }) trackingUrl?: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
  /** Renvoyer le message « Votre colis est en route » après correction */
  @IsOptional() @IsBoolean() resendNotification?: boolean;
}

export class AdminOrderStatusDto {
  @IsIn(['PREPARING', 'DELIVERED', 'RETURNED']) status!: 'PREPARING' | 'DELIVERED' | 'RETURNED';
}

export class AdminCancelDto {
  @IsOptional() @IsString() @MaxLength(300) reason?: string;
  /** Rembourser automatiquement le paiement */
  @IsOptional() @IsBoolean() refund?: boolean;
  @IsOptional() @IsBoolean() notifyCustomer?: boolean;
}

export class RefundDto {
  /** Montant en centimes ; absent = remboursement du solde restant */
  @IsOptional() @IsInt() @Min(1) amountCents?: number;
  @IsOptional() @IsString() @MaxLength(300) reason?: string;
  /** Remettre les articles en stock */
  @IsOptional() @IsBoolean() restock?: boolean;
}

export class OrderNoteDto {
  @IsString() @MaxLength(2000) internalNote!: string;
}

export class BulkShipDto {
  @IsArray() @ArrayMinSize(1) @IsString({ each: true }) orderIds!: string[];
}
