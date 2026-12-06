import { Module } from '@nestjs/common';
import { BookingModule } from '../booking/booking.module';
import { OrdersModule } from '../orders/orders.module';
import { WebhooksController } from './webhooks.controller';

@Module({ imports: [OrdersModule, BookingModule], controllers: [WebhooksController] })
export class WebhooksModule {}
