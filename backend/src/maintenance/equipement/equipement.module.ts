import { Module } from '@nestjs/common';
import { NotificationsModule } from 'src/notifications/notifications.module';
import { EquipementController } from './equipement.controller';
import { EquipementService } from './equipement.service';

@Module({
  imports: [NotificationsModule],
  controllers: [EquipementController],
  providers: [EquipementService],
})
export class EquipementModule {}
