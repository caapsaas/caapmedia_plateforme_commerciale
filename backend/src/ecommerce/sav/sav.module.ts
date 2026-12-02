import { Module } from '@nestjs/common';
import { SystemAuditModule } from '../../common/audit/audit.module';
import { NotificationsModule } from '../../notifications/notifications.module';
import { SavController } from './sav.controller';
import { SavService } from './sav.service';

@Module({
  imports: [SystemAuditModule, NotificationsModule],
  controllers: [SavController],
  providers: [SavService],
  exports: [SavService],
})
export class SavModule {}
