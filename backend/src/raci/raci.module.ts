import { Module } from '@nestjs/common';
import { SystemAuditModule } from '../common/audit/audit.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { RaciController } from './raci.controller';
import { RaciPdfService } from './raci-pdf.service';
import { RaciService } from './raci.service';

@Module({
  imports: [SystemAuditModule, NotificationsModule],
  controllers: [RaciController],
  providers: [RaciService, RaciPdfService],
  exports: [RaciService],
})
export class RaciModule {}
