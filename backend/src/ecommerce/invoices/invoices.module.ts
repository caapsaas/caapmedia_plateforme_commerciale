import { Module } from '@nestjs/common';
import { AccountingOutboxModule } from '../../accounting/outbox/accounting-outbox.module';
import { InvoicePdfService } from './invoice-pdf.service';
import { InvoicesController } from './invoices.controller';
import { InvoicesService } from './invoices.service';

@Module({
  imports: [AccountingOutboxModule],
  controllers: [InvoicesController],
  providers: [InvoicesService, InvoicePdfService],
})
export class InvoicesModule {}
