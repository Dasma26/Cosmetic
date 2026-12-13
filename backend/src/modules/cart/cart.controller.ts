import { Body, Controller, Delete, Get, Param, Patch, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsInt, IsString, Max, Min } from 'class-validator';
import { Public, TenantId } from '../../common/decorators';
import type { AppRequest } from '../../common/types';
import { CartService } from './cart.service';

class AddItemDto {
  @IsString() variantId!: string;
  @IsInt() @Min(1) @Max(999) quantity!: number;
}

class SetQuantityDto {
  @IsInt() @Min(0) @Max(999) quantity!: number;
}

class PromoDto {
  @IsString() code!: string;
}

/**
 * Panier persistant : rattaché au compte si la cliente est connectée, sinon identifié par
 * l'en-tête X-Cart-Token (renvoyé dans chaque réponse, à conserver côté navigateur / appli).
 */
@ApiTags('Panier')
@Public()
@Controller('cart')
export class CartController {
  constructor(private readonly cart: CartService) {}

  @Get()
  async get(@TenantId() tenantId: string, @Req() req: AppRequest) {
    const cart = await this.resolve(tenantId, req);
    return this.cart.view(tenantId, cart, this.identity(req));
  }

  @Post('items')
  async add(@TenantId() tenantId: string, @Req() req: AppRequest, @Body() dto: AddItemDto) {
    const cart = await this.resolve(tenantId, req);
    const result = await this.cart.addItem(tenantId, cart, dto.variantId, dto.quantity);
    return { ...result, cart: await this.cart.view(tenantId, cart, this.identity(req)) };
  }

  @Patch('items/:variantId')
  async setQuantity(@TenantId() tenantId: string, @Req() req: AppRequest, @Param('variantId') variantId: string, @Body() dto: SetQuantityDto) {
    const cart = await this.resolve(tenantId, req);
    await this.cart.setQuantity(tenantId, cart, variantId, dto.quantity);
    return this.cart.view(tenantId, cart, this.identity(req));
  }

  @Delete('items/:variantId')
  async remove(@TenantId() tenantId: string, @Req() req: AppRequest, @Param('variantId') variantId: string) {
    const cart = await this.resolve(tenantId, req);
    await this.cart.removeItem(cart, variantId);
    return this.cart.view(tenantId, cart, this.identity(req));
  }

  @Post('promo')
  async promo(@TenantId() tenantId: string, @Req() req: AppRequest, @Body() dto: PromoDto) {
    const cart = await this.resolve(tenantId, req);
    return this.cart.applyPromo(tenantId, cart, dto.code, this.identity(req));
  }

  @Delete('promo')
  async removePromo(@TenantId() tenantId: string, @Req() req: AppRequest) {
    const cart = await this.resolve(tenantId, req);
    return this.cart.removePromo(tenantId, cart, this.identity(req));
  }

  @Delete()
  async clear(@TenantId() tenantId: string, @Req() req: AppRequest) {
    const cart = await this.resolve(tenantId, req);
    await this.cart.clear(cart.id);
    return this.cart.view(tenantId, { ...cart, promoCode: null }, this.identity(req));
  }

  private resolve(tenantId: string, req: AppRequest) {
    return this.cart.resolve(tenantId, { userId: req.user?.id, token: req.headers['x-cart-token'] as string | undefined });
  }

  private identity(req: AppRequest) {
    return { userId: req.user?.id ?? null };
  }
}

