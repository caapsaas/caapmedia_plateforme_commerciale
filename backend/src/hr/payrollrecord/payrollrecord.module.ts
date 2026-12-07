import { Module } from '@nestjs/common';
import { PayrollRecordService } from './payrollrecord.service';
import { CameroonPayrollCalculatorService } from './cameroonpayrollcalculator.service';
import { PayrollBonusAndChargeService } from './payroll-bonus-and-charge.service';
import { PayrollCumulativeService } from './payroll-cumulative.service';
import { PayrollWorkflowService } from './payroll-workflow.service';
import { PayslipPdfService } from './payslip-pdf.service';
import { PayrollTransferOrderPdfService } from './payroll-transfer-order-pdf.service';
import { PayrollRecordController } from './payrollrecord.controller';
import { UtilsModule } from '../../common/utils/utils.module';
import { AccountingModule } from '../../accounting/accounting.module';
import { NotificationsModule } from '../../notifications/notifications.module';

@Module({
  imports: [UtilsModule, AccountingModule, NotificationsModule],
  controllers: [PayrollRecordController],
  providers: [
    PayrollRecordService,
    CameroonPayrollCalculatorService,
    PayrollBonusAndChargeService,
    PayrollCumulativeService,
    PayrollWorkflowService,
    PayslipPdfService,
    PayrollTransferOrderPdfService,
  ],
  exports: [
    PayrollBonusAndChargeService,
    PayrollRecordService,
    PayrollCumulativeService,
    CameroonPayrollCalculatorService,
    PayrollWorkflowService,
    PayslipPdfService,
    PayrollTransferOrderPdfService,
  ],
})
export class PayrollrecordModule {}
