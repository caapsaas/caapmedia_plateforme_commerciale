import { MeetingReportsService } from './meeting-reports.service';
import { Module } from '@nestjs/common';
import { SecretariatService } from './secretariat.service';
import { SecretariatController } from './secretariat.controller';
import { LoggerService } from '../common/utils/logger/logger.service';
import { EmailService } from '../common/utils/email/email.service';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [NotificationsModule],
  controllers: [SecretariatController],
  providers: [
    SecretariatService,
    MeetingReportsService,
    LoggerService,
    EmailService,
  ],
})
export class SecretariatModule {}
