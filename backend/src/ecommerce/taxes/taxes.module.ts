import { Module } from '@nestjs/common';
import { TaxesService } from './taxes.service';
import { TaxesController } from './taxes.controller';
import { TaxRegimesController } from './tax-regimes.controller';
import { TaxRegimesService } from './tax-regimes.service';

@Module({
  providers: [TaxesService, TaxRegimesService],
  controllers: [TaxesController, TaxRegimesController],
})
export class TaxesModule {}
