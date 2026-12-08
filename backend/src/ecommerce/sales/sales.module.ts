import { Module } from '@nestjs/common';
import { AccountingOutboxModule } from '../../accounting/outbox/accounting-outbox.module';
import { SalesService } from './sales.service';
import { SalesController } from './sales.controller';
import { ProductSpecsModule } from '../products/product-specs/product-specs.module';
import { NotificationsModule } from '../../notifications/notifications.module';
import { QuotesModule } from '../../crm/quotes/quotes.module';

@Module({
  imports: [
    ProductSpecsModule,
    NotificationsModule,
    AccountingOutboxModule,
    QuotesModule,
  ],
  controllers: [SalesController],
  providers: [SalesService],
})
export class SalesModule {}
