import { Module } from '@nestjs/common';
import { BookingModule } from '../booking/booking.module';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

@Module({ imports: [BookingModule], controllers: [DashboardController], providers: [DashboardService] })
export class DashboardModule {}
