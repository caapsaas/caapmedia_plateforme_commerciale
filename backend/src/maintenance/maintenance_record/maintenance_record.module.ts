import { Module } from '@nestjs/common';
import { NotificationsModule } from 'src/notifications/notifications.module';
import { MaintenanceRecordController } from './maintenance_record.controller';
import { MaintenanceRecordService } from './maintenance_record.service';

@Module({
  imports: [NotificationsModule],
  controllers: [MaintenanceRecordController],
  providers: [MaintenanceRecordService],
})
export class MaintenanceRecordModule {}
