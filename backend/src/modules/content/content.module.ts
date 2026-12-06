import { Module } from '@nestjs/common';
import { BookingModule } from '../booking/booking.module';
import { CatalogModule } from '../catalog/catalog.module';
import { AdminContentController, AdminMessagesController, AdminNewsletterController, SiteController } from './content.controller';
import { ContentService } from './content.service';

@Module({
  imports: [CatalogModule, BookingModule],
  controllers: [SiteController, AdminContentController, AdminMessagesController, AdminNewsletterController],
  providers: [ContentService],
  exports: [ContentService],
})
export class ContentModule {}
