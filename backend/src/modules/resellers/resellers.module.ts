import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CartModule } from '../cart/cart.module';
import { ResellerAccountController, ResellerAdminController, ResellerPublicController } from './resellers.controller';
import { ResellersService } from './resellers.service';

@Module({
  imports: [AuthModule, CartModule],
  controllers: [ResellerPublicController, ResellerAccountController, ResellerAdminController],
  providers: [ResellersService],
})
export class ResellersModule {}
