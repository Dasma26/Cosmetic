import { Module } from '@nestjs/common';
import { AccountAppointmentsController, AdminAgendaController, AdminServicesController, BookingController } from './booking.controller';
import { AvailabilityService } from './availability.service';
import { BookingService } from './booking.service';
import { ServicesService } from './services.service';

@Module({
  controllers: [BookingController, AccountAppointmentsController, AdminAgendaController, AdminServicesController],
  providers: [BookingService, ServicesService, AvailabilityService],
  exports: [BookingService, ServicesService, AvailabilityService],
})
export class BookingModule {}
