import { Module } from '@nestjs/common';
import { AccountingOutboxModule } from '../../accounting/outbox/accounting-outbox.module';
import { NotificationsModule } from '../../notifications/notifications.module';
import { InvoicePdfService } from './invoice-pdf.service';
import { InvoicesController } from './invoices.controller';
import { InvoicesService } from './invoices.service';

@Module({
  imports: [AccountingOutboxModule, NotificationsModule],
  controllers: [InvoicesController],
  providers: [InvoicesService, InvoicePdfService],
  exports: [InvoicesService, InvoicePdfService],
})
export class InvoicesModule {}
