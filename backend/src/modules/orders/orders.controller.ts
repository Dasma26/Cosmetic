import { Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, Patch, Post, Query, Req, Res, StreamableFile } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { CurrentTenant, CurrentUser, Public, RequirePermission, Roles, TenantId } from '../../common/decorators';
import { PaginationQuery } from '../../common/dto/common.dto';
import { parseFormat, sendExport } from '../../common/utils/export-file';
import type { AppRequest, AuthUser } from '../../common/types';
import { PrismaService } from '../../prisma/prisma.service';
import { ShippingService } from '../shipping/shipping.service';
import { CartService } from '../cart/cart.service';
import { Tenant } from '@prisma/client';
import { InvoicesService } from './invoices.service';
import {
  AdminCancelDto,
  AdminOrderQuery,
  AdminOrderStatusDto,
  BulkShipDto,
  CancelOrderDto,
  CheckoutDto,
  CreateShipmentDto,
  OrderNoteDto,
  RefundDto,
  ReturnRequestDto,
  ShippingQuoteDto,
  TrackQuery,
  UpdateShipmentDto,
} from './orders.dto';
import { OrdersService } from './orders.service';
import { ShipmentsService } from './shipments.service';

function pdf(res: Response, file: { buffer: Buffer; filename: string }, inline = true) {
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${file.filename}"`, 'Cache-Control': 'private, no-store' });
  return new StreamableFile(file.buffer);
}

// ─── Tunnel de commande ─────────────────────────────────────────────────────

@ApiTags('Commande')
@Controller('checkout')
export class CheckoutController {
  constructor(
    private readonly orders: OrdersService,
    private readonly shipping: ShippingService,
    private readonly cart: CartService,
    private readonly prisma: PrismaService,
  ) {}

  /** Options de livraison + total pour une adresse (étape « Livraison ») */
  @Public()
  @Post('shipping-options')
  async options(@TenantId() tenantId: string, @Req() req: AppRequest, @Body() dto: ShippingQuoteDto) {
    let country = dto.country;
    if (dto.addressId && req.user) {
      const address = await this.prisma.address.findFirst({ where: { id: dto.addressId, userId: req.user.id, tenantId } });
      country = address?.country;
    }
    if (!country) return [];
    const cart = await this.cart.resolve(tenantId, { userId: req.user?.id, token: req.headers['x-cart-token'] as string | undefined });
    const view = await this.cart.view(tenantId, cart, { userId: req.user?.id });
    return this.shipping.quote(tenantId, { country, weightGrams: view.weightGrams, subtotalCents: view.subtotalAfterDiscountCents, freeShipping: view.freeShipping, thresholdCents: view.reseller?.shippingThresholdCents });
  }

  @Public()
  @Post()
  create(@CurrentTenant() tenant: Tenant, @Req() req: AppRequest, @Body() dto: CheckoutDto) {
    return this.orders.checkout(tenant, req.user, dto, req.headers['x-cart-token'] as string | undefined);
  }

  /** Mode développement uniquement (sans clé Stripe) : valide le paiement */
  @Public()
  @HttpCode(200)
  @Post('orders/:id/simulate-payment')
  simulate(@TenantId() tenantId: string, @Req() req: AppRequest, @Param('id') id: string) {
    return this.orders.simulatePayment(tenantId, id, req.user);
  }

  /** Suivi d'une commande d'invité : numéro + e-mail (10 essais / minute : pas de recherche à l'aveugle) */
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Get('track')
  track(@TenantId() tenantId: string, @Query() q: TrackQuery) {
    return this.orders.track(tenantId, q.number, q.email);
  }
}

// ─── Espace client ──────────────────────────────────────────────────────────

@ApiTags('Compte · Commandes')
@Controller('account/orders')
export class AccountOrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly invoices: InvoicesService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  list(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Query() q: PaginationQuery) {
    return this.orders.listForUser(tenantId, user.id, q.page, q.pageSize);
  }

  @Get(':id')
  get(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.orders.getForUser(tenantId, user.id, id);
  }

  @HttpCode(200)
  @Post(':id/cancel')
  cancel(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: CancelOrderDto) {
    return this.orders.customerCancel(tenantId, user.id, id, dto.reason);
  }

  @HttpCode(200)
  @Post(':id/return')
  requestReturn(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: ReturnRequestDto) {
    return this.orders.requestReturn(tenantId, user.id, id, dto.reason);
  }

  @Get(':id/invoices/:invoiceId')
  async invoice(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Param('id') id: string, @Param('invoiceId') invoiceId: string, @Res({ passthrough: true }) res: Response) {
    await this.orders.getForUser(tenantId, user.id, id); // vérifie que la commande appartient bien à la cliente
    const owns = await this.prisma.invoice.findFirst({ where: { id: invoiceId, orderId: id, tenantId } });
    if (!owns) throw new NotFoundException('Facture introuvable');
    return pdf(res, await this.invoices.getPdf(tenantId, invoiceId));
  }
}

// ─── Admin : commandes & expéditions ────────────────────────────────────────

@ApiTags('Admin · Commandes')
@Roles('ADMIN', 'STAFF')
@RequirePermission('orders')
@Controller('admin/orders')
export class AdminOrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly invoices: InvoicesService,
  ) {}

  @Get()
  list(@TenantId() tenantId: string, @Query() q: AdminOrderQuery) {
    return this.orders.adminList(tenantId, q);
  }

  @Get('to-ship')
  @RequirePermission('shipping')
  toShip(@TenantId() tenantId: string) {
    return this.orders.toShip(tenantId);
  }

  /** Export des commandes : CSV (défaut) ou PDF (`?format=pdf`) */
  @Get('export.csv')
  async exportCsv(@CurrentTenant() tenant: Tenant, @Query() q: AdminOrderQuery, @Query('format') format: string | undefined, @Res({ passthrough: true }) res: Response) {
    return sendExport(res, await this.orders.exportCsv(tenant.id, q), parseFormat(format), 'commandes', { shop: tenant.name });
  }

  @Get(':id')
  get(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.orders.adminGet(tenantId, id);
  }

  /** Bon de préparation imprimable */
  @Get(':id/picking-slip')
  async pickingSlip(@TenantId() tenantId: string, @Param('id') id: string, @Res({ passthrough: true }) res: Response) {
    return pdf(res, await this.orders.pickingSlip(tenantId, id));
  }

  @Get(':id/invoices/:invoiceId')
  async invoice(@TenantId() tenantId: string, @Param('invoiceId') invoiceId: string, @Res({ passthrough: true }) res: Response) {
    return pdf(res, await this.invoices.getPdf(tenantId, invoiceId));
  }

  @Patch(':id/status')
  setStatus(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: AdminOrderStatusDto) {
    return this.orders.setStatus(tenantId, id, dto.status, user.id);
  }

  @Patch(':id/note')
  note(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: OrderNoteDto) {
    return this.orders.setInternalNote(tenantId, id, dto.internalNote);
  }

  @HttpCode(200)
  @Post(':id/cancel')
  cancel(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: AdminCancelDto) {
    return this.orders.cancel(tenantId, id, { refund: dto.refund ?? true, notify: dto.notifyCustomer ?? true, by: 'ADMIN', reason: dto.reason, actorId: user.id });
  }

  @HttpCode(200)
  @Post(':id/refund')
  refund(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: RefundDto) {
    return this.orders.refund(tenantId, id, dto, user.id);
  }
}

@ApiTags('Admin · Expéditions')
@Roles('ADMIN', 'STAFF')
@RequirePermission('shipping')
@Controller('admin')
export class AdminShipmentsController {
  constructor(private readonly shipments: ShipmentsService) {}

  /** Ajoute un colis (transporteur + numéro de suivi) : la cliente est prévenue par e-mail et notification */
  @Post('orders/:id/shipments')
  create(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: CreateShipmentDto) {
    return this.shipments.create(tenantId, id, dto, user.id);
  }

  @Post('orders/mark-preparing')
  @HttpCode(200)
  bulkPreparing(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Body() dto: BulkShipDto) {
    return this.shipments.bulkMarkPreparing(tenantId, dto.orderIds, user.id);
  }

  @Patch('shipments/:id')
  update(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: UpdateShipmentDto) {
    return this.shipments.update(tenantId, id, dto);
  }

  @HttpCode(200)
  @Post('shipments/:id/delivered')
  delivered(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.shipments.markDelivered(tenantId, id, user.id);
  }

  @Delete('shipments/:id')
  remove(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.shipments.remove(tenantId, id, user.id);
  }
}
