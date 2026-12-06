import { Module } from '@nestjs/common';
import { AbandonedCartsService, AdminCartsController } from './abandoned.service';
import { CartController } from './cart.controller';
import { CartService } from './cart.service';

@Module({
  controllers: [CartController, AdminCartsController],
  providers: [CartService, AbandonedCartsService],
  exports: [CartService, AbandonedCartsService],
})
export class CartModule {}
