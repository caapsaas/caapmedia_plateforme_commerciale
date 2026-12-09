import { MaterialNeedsModule } from '../../purchase/material-needs/material-needs.module';
import { Module } from '@nestjs/common';
import { AccountingOutboxModule } from '../../accounting/outbox/accounting-outbox.module';
import { EntriesModule } from '../../accounting/entries/entries.module';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { OrderControlsController } from './order-controls.controller';
import { OrderControlsService } from './order-controls.service';
import { OrderReceiptPdfService } from './order-receipt-pdf.service';
import { ProductSpecsModule } from '../products/product-specs/product-specs.module';
import { NotificationsModule } from '../../notifications/notifications.module';
import { QuotesModule } from '../../crm/quotes/quotes.module';

@Module({
  imports: [MaterialNeedsModule, 
    ProductSpecsModule,
    NotificationsModule,
    EntriesModule,
    AccountingOutboxModule,
    QuotesModule,
  ],
  controllers: [OrdersController, OrderControlsController],
  providers: [OrdersService, OrderControlsService, OrderReceiptPdfService],
})
export class OrdersModule {}
