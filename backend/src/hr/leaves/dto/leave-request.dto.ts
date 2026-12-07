import {
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Min,
  MinLength,
} from 'class-validator';
import { LeaveType } from '@prisma/client';

export class CreateLeaveRequestDto {
  @IsOptional()
  @IsString()
  employeeId?: string;

  @IsEnum(LeaveType)
  leaveType: LeaveType;

  @IsDateString()
  startDate: string;

  @IsDateString()
  endDate: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  daysCount?: number;

  @IsString()
  @MinLength(3)
  reason: string;
}

export class RejectLeaveRequestDto {
  @IsString()
  @MinLength(3)
  rejectionReason: string;
}
