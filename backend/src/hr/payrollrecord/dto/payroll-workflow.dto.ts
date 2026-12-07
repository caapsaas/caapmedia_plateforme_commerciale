import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Min,
} from 'class-validator';
import { PaymentMethod } from '@prisma/client';

export class UpdatePayrollVariablesDto {
  @IsOptional()
  @IsNumber()
  @Min(0)
  overtimeHours?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  overtime?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  allowances?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  bonus?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  otherEarnings?: number;

  @IsOptional()
  @IsBoolean()
  isAbsenceDeducted?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  otherDeductions?: number;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class PeriodActionDto {
  @Matches(/^\d{4}-\d{2}$/, {
    message: 'La période doit être au format YYYY-MM.',
  })
  period: string;

  @IsOptional()
  @IsString()
  subsidiaryId?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  recordIds?: string[];
}

export class CreatePayrollBatchDto {
  @Matches(/^\d{4}-\d{2}$/, {
    message: 'La période doit être au format YYYY-MM.',
  })
  period: string;

  @IsOptional()
  @IsString()
  subsidiaryId?: string;

  @IsEnum(PaymentMethod)
  paymentMethod: PaymentMethod;

  @IsString()
  treasuryAccountId: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  recordIds?: string[];

  @IsOptional()
  @IsString()
  notes?: string;
}
