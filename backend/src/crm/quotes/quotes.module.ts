import { Module } from '@nestjs/common';
import { QuoteCalculatorService } from './quote-calculator.service';
import { QuotePdfService } from './quote-pdf.service';
import { QuotesController } from './quotes.controller';
import { QuotesService } from './quotes.service';

@Module({
  controllers: [QuotesController],
  providers: [QuotesService, QuoteCalculatorService, QuotePdfService],
  exports: [QuotesService, QuoteCalculatorService],
})
export class QuotesModule {}
