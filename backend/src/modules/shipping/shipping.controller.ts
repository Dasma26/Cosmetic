import { Body, Controller, Delete, Get, Global, Module, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsIn, IsInt, IsNotEmptyObject, IsObject, IsOptional, IsString, Matches, Min } from 'class-validator';
import { Public, RequirePermission, Roles, TenantId } from '../../common/decorators';
import { ShippingService } from './shipping.service';

class ZoneDto {
  @IsNotEmptyObject() name!: Record<string, string>;
  @IsArray() @IsString({ each: true }) countries!: string[];
  @IsOptional() @IsInt() position?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

class RateDto {
  @IsNotEmptyObject() name!: Record<string, string>;
  @IsOptional() @IsIn(['FLAT', 'WEIGHT', 'PRICE']) type?: 'FLAT' | 'WEIGHT' | 'PRICE';
  @IsInt() @Min(0) priceCents!: number;
  @IsOptional() @IsInt() minWeightGrams?: number | null;
  @IsOptional() @IsInt() maxWeightGrams?: number | null;
  @IsOptional() @IsInt() minSubtotalCents?: number | null;
  @IsOptional() @IsInt() maxSubtotalCents?: number | null;
  @IsOptional() @IsInt() freeAboveCents?: number | null;
  @IsOptional() @IsObject() estimate?: Record<string, string>;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsInt() position?: number;
}

class CarrierDto {
  @IsString() name!: string;
  @IsOptional() @Matches(/^[a-z0-9-]+$/) code?: string;
  /** Utilisez {number} à l'emplacement du numéro de suivi */
  @IsOptional() @IsString() trackingUrlTemplate?: string | null;
  @IsOptional() @IsString() logoUrl?: string | null;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsInt() position?: number;
}

class QuoteQuery {
  @IsString() country!: string;
  @Type(() => Number) @IsInt() weightGrams!: number;
  @Type(() => Number) @IsInt() subtotalCents!: number;
}

@ApiTags('Livraison')
@Public()
@Controller('shipping')
export class ShippingController {
  constructor(private readonly shipping: ShippingService) {}

  @Get('countries')
  countries(@TenantId() tenantId: string) {
    return this.shipping.countries(tenantId);
  }

  @Get('quote')
  quote(@TenantId() tenantId: string, @Query() q: QuoteQuery) {
    return this.shipping.quote(tenantId, q);
  }
}

@ApiTags('Admin · Livraison')
@Roles('ADMIN', 'STAFF')
@RequirePermission('settings')
@Controller('admin/shipping')
export class AdminShippingController {
  constructor(private readonly shipping: ShippingService) {}

  @Get('zones')
  zones(@TenantId() tenantId: string) {
    return this.shipping.zones(tenantId);
  }

  @Post('zones')
  createZone(@TenantId() tenantId: string, @Body() dto: ZoneDto) {
    return this.shipping.createZone(tenantId, dto);
  }

  @Patch('zones/:id')
  updateZone(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: ZoneDto) {
    return this.shipping.updateZone(tenantId, id, dto);
  }

  @Delete('zones/:id')
  removeZone(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.shipping.removeZone(tenantId, id);
  }

  @Post('zones/:id/rates')
  createRate(@TenantId() tenantId: string, @Param('id') zoneId: string, @Body() dto: RateDto) {
    return this.shipping.createRate(tenantId, zoneId, dto);
  }

  @Patch('rates/:id')
  updateRate(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: RateDto) {
    return this.shipping.updateRate(tenantId, id, dto);
  }

  @Delete('rates/:id')
  removeRate(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.shipping.removeRate(tenantId, id);
  }
}

/** Transporteurs : consultables par la personne qui expédie (droit « shipping ») */
@ApiTags('Admin · Transporteurs')
@Roles('ADMIN', 'STAFF')
@RequirePermission('shipping')
@Controller('admin/carriers')
export class AdminCarriersController {
  constructor(private readonly shipping: ShippingService) {}

  @Get()
  list(@TenantId() tenantId: string) {
    return this.shipping.carriers(tenantId);
  }

  @Post()
  create(@TenantId() tenantId: string, @Body() dto: CarrierDto) {
    const code = dto.code ?? dto.name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return this.shipping.createCarrier(tenantId, { ...dto, code });
  }

  @Patch(':id')
  update(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: CarrierDto) {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { code, ...data } = dto;
    return this.shipping.updateCarrier(tenantId, id, data);
  }

  @Delete(':id')
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.shipping.removeCarrier(tenantId, id);
  }
}

@Global()
@Module({
  controllers: [ShippingController, AdminShippingController, AdminCarriersController],
  providers: [ShippingService],
  exports: [ShippingService],
})
export class ShippingModule {}
