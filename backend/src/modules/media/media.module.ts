import { BullModule } from '@nestjs/bullmq';
import { Global, Module } from '@nestjs/common';
import { QUEUE_MEDIA } from '../../queues';
import { ImageProcessorService } from './image-processor.service';
import { MediaController, MediaProcessor } from './media.controller';
import { MediaService } from './media.service';
import { StorageService } from './storage.service';
import { VideoUploadService } from './video-upload.service';

@Global()
@Module({
  imports: [BullModule.registerQueue({ name: QUEUE_MEDIA })],
  controllers: [MediaController],
  providers: [MediaService, StorageService, ImageProcessorService, MediaProcessor, VideoUploadService],
  exports: [MediaService, StorageService],
})
export class MediaModule {}
