import { Module } from '@nestjs/common';
import { AccountingAccessModule } from 'src/accounting-access/accounting-access.module';
import { EntriesModule } from '../entries/entries.module';
import { PeriodsModule } from '../periods/periods.module';
import { YearEndClosingController } from './year-end-closing.controller';
import { YearEndClosingService } from './year-end-closing.service';

@Module({
  imports: [AccountingAccessModule, EntriesModule, PeriodsModule],
  controllers: [YearEndClosingController],
  providers: [YearEndClosingService],
})
export class YearEndClosingModule {}
