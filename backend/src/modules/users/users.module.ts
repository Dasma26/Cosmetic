import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BookingModule } from '../booking/booking.module';
import { AccountService } from './account.service';
import { AdminUsersService } from './admin-users.service';
import { AccountController, AdminCustomersController, AdminTeamController } from './users.controller';

@Module({
  imports: [AuthModule, BookingModule],
  controllers: [AccountController, AdminCustomersController, AdminTeamController],
  providers: [AccountService, AdminUsersService],
})
export class UsersModule {}
