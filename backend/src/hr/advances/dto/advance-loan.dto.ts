import {
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  MinLength,
} from 'class-validator';
import { AdvanceLoanType } from '@prisma/client';

export class CreateAdvanceLoanDto {
  @IsOptional()
  @IsString()
  employeeId?: string;

  @IsEnum(AdvanceLoanType)
  type: AdvanceLoanType;

  @IsNumber()
  @Min(1000)
  amount: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(24)
  installmentsCount?: number;

  @Matches(/^\d{4}-\d{2}$/, {
    message: 'startPeriod doit être au format YYYY-MM.',
  })
  startPeriod: string;

  @IsString()
  @MinLength(3)
  reason: string;
}

export class RejectAdvanceLoanDto {
  @IsString()
  @MinLength(3)
  rejectionReason: string;
}

export class DisburseAdvanceLoanDto {
  @IsString()
  treasuryAccountId: string;

  @IsOptional()
  @IsString()
  reference?: string;
}
