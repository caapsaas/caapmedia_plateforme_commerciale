import { Module } from '@nestjs/common';
import { AccountingOutboxModule } from '../../accounting/outbox/accounting-outbox.module';
import { NotificationsModule } from '../../notifications/notifications.module';
import { CreditNotePdfService } from './credit-note-pdf.service';
import { CreditNotesController } from './credit-notes.controller';
import { CreditNotesService } from './credit-notes.service';

@Module({
  imports: [AccountingOutboxModule, NotificationsModule],
  controllers: [CreditNotesController],
  providers: [CreditNotesService, CreditNotePdfService],
  exports: [CreditNotesService, CreditNotePdfService],
})
export class CreditNotesModule {}
