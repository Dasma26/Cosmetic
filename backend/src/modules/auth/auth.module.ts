import { Module } from '@nestjs/common';
import { CartModule } from '../cart/cart.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { PasskeyService } from './passkey.service';

@Module({
  imports: [CartModule],
  controllers: [AuthController],
  providers: [AuthService, PasskeyService],
  exports: [AuthService],
})
export class AuthModule {}
