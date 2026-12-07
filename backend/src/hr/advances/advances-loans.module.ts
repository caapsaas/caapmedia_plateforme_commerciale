import { Module } from '@nestjs/common';
import { AccountingModule } from 'src/accounting/accounting.module';
import { NotificationsModule } from 'src/notifications/notifications.module';
import { AdvancesLoansController } from './advances-loans.controller';
import { AdvancesLoansService } from './advances-loans.service';

@Module({
  imports: [NotificationsModule, AccountingModule],
  controllers: [AdvancesLoansController],
  providers: [AdvancesLoansService],
  exports: [AdvancesLoansService],
})
export class AdvancesModule {}
