import { Module } from '@nestjs/common';
import { DocumentsModule } from '../documents/documents.module';
import { EmailModule } from '../email/email.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { RateLimitModule } from '../rate-limit/rate-limit.module';
import {
  AdminRefundsController,
  RefundsController,
} from './refunds.controller';
import { RefundsService } from './refunds.service';

@Module({
  imports: [DocumentsModule, EmailModule, NotificationsModule, RateLimitModule],
  controllers: [RefundsController, AdminRefundsController],
  providers: [RefundsService],
  exports: [RefundsService],
})
export class RefundsModule {}
