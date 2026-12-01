import { Module } from '@nestjs/common';
import { EmailService } from 'src/common/utils/email/email.service';
import { NotificationDispatcherService } from './notification-dispatcher.service';
import { NotificationSchedulerService } from './notification-scheduler.service';
import { NotificationsService } from './notifications.service';
import { NotificationsController } from './notifications.controller';
import { NotificationsSseController } from './notifications-sse.controller';
import { NotificationsSseService } from './notifications-sse.service';
import { OrderNotificationsService } from './order-notifications.service';
import { WhatsappNotifierService } from './whatsapp-notifier.service';

@Module({
  controllers: [NotificationsController, NotificationsSseController],
  providers: [
    NotificationsService,
    NotificationsSseService,
    OrderNotificationsService,
    EmailService,
    WhatsappNotifierService,
    NotificationDispatcherService,
    NotificationSchedulerService,
  ],
  exports: [
    NotificationsService,
    OrderNotificationsService,
    NotificationDispatcherService,
  ],
})
export class NotificationsModule {}
