import { Module } from '@nestjs/common';
import { CartModule } from '../cart/cart.module';
import { CatalogModule } from '../catalog/catalog.module';
import { InvoicesService } from './invoices.service';
import { AccountOrdersController, AdminOrdersController, AdminShipmentsController, CheckoutController } from './orders.controller';
import { OrdersService } from './orders.service';
import { ShipmentsService } from './shipments.service';

@Module({
  imports: [CartModule, CatalogModule],
  controllers: [CheckoutController, AccountOrdersController, AdminOrdersController, AdminShipmentsController],
  providers: [OrdersService, ShipmentsService, InvoicesService],
  exports: [OrdersService, ShipmentsService, InvoicesService],
})
export class OrdersModule {}
