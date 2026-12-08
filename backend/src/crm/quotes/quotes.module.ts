import { Module } from '@nestjs/common';
import { OrderLineCostingService } from './order-line-costing.service';
import { QuoteCalculatorService } from './quote-calculator.service';
import { QuotePdfService } from './quote-pdf.service';
import { QuotesController } from './quotes.controller';
import { QuotesService } from './quotes.service';

@Module({
  controllers: [QuotesController],
  providers: [
    QuotesService,
    QuoteCalculatorService,
    QuotePdfService,
    OrderLineCostingService,
  ],
  exports: [QuotesService, QuoteCalculatorService, OrderLineCostingService],
})
export class QuotesModule {}
