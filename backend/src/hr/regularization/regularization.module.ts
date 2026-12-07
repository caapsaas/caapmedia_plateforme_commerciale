import { Module } from '@nestjs/common';
import { NotificationsModule } from 'src/notifications/notifications.module';
import { RegularizationController } from './regularization.controller';
import { RegularizationService } from './regularization.service';

@Module({
  imports: [NotificationsModule],
  controllers: [RegularizationController],
  providers: [RegularizationService],
  exports: [RegularizationService],
})
export class RegularizationModule {}
