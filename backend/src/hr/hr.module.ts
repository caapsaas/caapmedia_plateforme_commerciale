import { Module } from '@nestjs/common';
import { EmployeeModule } from './employee/employee.module';
import { AttendancerecordModule } from './attendancerecord/attendancerecord.module';
import { PayrollrecordModule } from './payrollrecord/payrollrecord.module';
import { AbsencerecordModule } from './absencerecord/absencerecord.module';
import { PreHireTrainingModule } from './pre-hire-training/pre-hire-training.module';
import { RegularizationModule } from './regularization/regularization.module';
import { LeavesModule } from './leaves/leave-requests.module';
import { AdvancesModule } from './advances/advances-loans.module';

@Module({
  imports: [
    EmployeeModule,
    AttendancerecordModule,
    PayrollrecordModule,
    AbsencerecordModule,
    PreHireTrainingModule,
    RegularizationModule,
    LeavesModule,
    AdvancesModule,
  ],
})
export class HrModule {}
