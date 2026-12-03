import { Module } from '@nestjs/common';
import { AccountingAccessModule } from 'src/accounting-access/accounting-access.module';
import { AccountsModule } from '../accounts/accounts.module';
import { BankReconciliationController } from './bank-reconciliation.controller';
import { BankReconciliationService } from './bank-reconciliation.service';

@Module({
  imports: [AccountingAccessModule, AccountsModule],
  controllers: [BankReconciliationController],
  providers: [BankReconciliationService],
})
export class BankReconciliationModule {}
