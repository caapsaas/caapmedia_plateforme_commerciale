import { MaterialNeedsModule } from '../material-needs/material-needs.module';
import { Module } from '@nestjs/common';
import { PurchaseOrdersController } from './purchase-orders.controller';
import { PurchaseOrdersService } from './purchase-orders.service';
import { AccountingOutboxModule } from 'src/accounting/outbox/accounting-outbox.module';

@Module({
  imports: [MaterialNeedsModule, AccountingOutboxModule],
  controllers: [PurchaseOrdersController],
  providers: [PurchaseOrdersService],
  exports: [PurchaseOrdersService],
})
export class PurchaseOrdersModule {}
