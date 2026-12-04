import { Module } from '@nestjs/common';
import { AccountingOutboxModule } from 'src/accounting/outbox/accounting-outbox.module';
import { NotificationsModule } from 'src/notifications/notifications.module';
import { TaxDeclarationCalculatorService } from './tax-declaration-calculator.service';
import { TaxDeclarationPaymentService } from './tax-declaration-payment.service';
import { TaxDeclarationsController } from './tax-declarations.controller';
import { TaxDeclarationsScheduler } from './tax-declarations.scheduler';
import { TaxDeclarationsService } from './tax-declarations.service';

@Module({
  imports: [AccountingOutboxModule, NotificationsModule],
  controllers: [TaxDeclarationsController],
  providers: [
    TaxDeclarationsService,
    TaxDeclarationCalculatorService,
    TaxDeclarationPaymentService,
    TaxDeclarationsScheduler,
  ],
})
export class TaxDeclarationsModule {}
