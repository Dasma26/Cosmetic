import { BullModule } from '@nestjs/bullmq';
import { Global, Module } from '@nestjs/common';
import { QUEUE_NOTIFICATIONS } from '../../queues';
import { MailService } from './mail.service';
import { AdminEmailTemplatesController, NotificationsController } from './notifications.controller';
import { NotificationsProcessor } from './notifications.processor';
import { NotificationsService } from './notifications.service';
import { PushService } from './push.service';
import { TemplatesService } from './templates.service';

@Global()
@Module({
  imports: [BullModule.registerQueue({ name: QUEUE_NOTIFICATIONS })],
  controllers: [NotificationsController, AdminEmailTemplatesController],
  providers: [NotificationsService, TemplatesService, MailService, PushService, NotificationsProcessor],
  exports: [NotificationsService, TemplatesService, MailService, PushService],
})
export class NotificationsModule {}
