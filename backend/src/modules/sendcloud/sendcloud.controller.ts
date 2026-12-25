import { BadRequestException, Body, Controller, Get, Headers, HttpCode, Logger, Module, Param, Post, Query, Req, StreamableFile } from '@nestjs/common';
import { ApiExcludeController, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import type { Request } from 'express';
import { CurrentUser, NoTenant, Public, RequirePermission, Roles, TenantId } from '../../common/decorators';
import type { AuthUser } from '../../common/types';
import { OrdersModule } from '../orders/orders.module';
import { isDeliveredStatus, verifySignature } from './sendcloud.logic';
import { SendcloudService } from './sendcloud.service';

class OptionsQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(30_000) weightGrams?: number;
}

class LabelDto {
  @IsString() @MaxLength(120) shippingOptionCode!: string;
  @Type(() => Number) @IsInt() @Min(1) contractId!: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(30_000) weightGrams?: number;
  @IsOptional() @IsBoolean() notifyCustomer?: boolean;
}

@ApiTags('Admin · Sendcloud')
@Roles('ADMIN', 'STAFF')
@RequirePermission('shipping')
@Controller('admin/sendcloud')
export class AdminSendcloudController {
  constructor(private readonly sendcloud: SendcloudService) {}

  @Get('status')
  status() {
    return { configured: this.sendcloud.isConfigured() };
  }

  @Get('orders/:orderId/options')
  options(@TenantId() tenantId: string, @Param('orderId') orderId: string, @Query() q: OptionsQuery) {
    return this.sendcloud.options(tenantId, orderId, q.weightGrams);
  }

  @Post('orders/:orderId/label')
  label(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Param('orderId') orderId: string, @Body() dto: LabelDto) {
    return this.sendcloud.createLabel(tenantId, orderId, dto, user.id);
  }

  @Get('shipments/:shipmentId/label')
  async pdf(@TenantId() tenantId: string, @Param('shipmentId') shipmentId: string) {
    const { buffer, filename } = await this.sendcloud.labelPdf(tenantId, shipmentId);
    return new StreamableFile(buffer, { type: 'application/pdf', disposition: `inline; filename="${filename}"` });
  }
}

/**
 * Webhook Sendcloud (POST /webhooks/sendcloud) — signature HMAC-SHA256 vérifiée sur le corps brut.
 * À déclarer dans Sendcloud → Réglages → Intégrations → Sendcloud API → URL de webhook.
 * Seul « colis livré » est utilisé : le colis et la commande passent à « Livré » sans saisie.
 */
@ApiExcludeController()
@Public()
@NoTenant()
@Controller('webhooks')
export class SendcloudWebhookController {
  private readonly logger = new Logger('SendcloudWebhook');

  constructor(private readonly sendcloud: SendcloudService) {}

  @Post('sendcloud')
  @HttpCode(200)
  async handle(@Req() req: Request & { rawBody?: Buffer }, @Headers('sendcloud-signature') signature?: string) {
    if (!req.rawBody || !verifySignature(req.rawBody, signature, this.sendcloud.webhookSecret)) {
      this.logger.warn('Signature Sendcloud absente ou invalide');
      throw new BadRequestException('Signature invalide');
    }
    const event = req.body as { action?: string; parcel?: { tracking_number?: string; status?: unknown } };
    if (event?.action === 'parcel_status_changed' && event.parcel?.tracking_number && isDeliveredStatus(event.parcel.status)) {
      const done = await this.sendcloud.markDeliveredByTracking(event.parcel.tracking_number);
      if (done) this.logger.log(`Colis ${event.parcel.tracking_number} livré (Sendcloud)`);
    }
    return { received: true };
  }
}

@Module({
  imports: [OrdersModule],
  controllers: [AdminSendcloudController, SendcloudWebhookController],
  providers: [SendcloudService],
})
export class SendcloudModule {}
