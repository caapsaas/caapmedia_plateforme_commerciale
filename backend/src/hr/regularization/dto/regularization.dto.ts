import {
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';
import { RegularizationAction, RegularizationReason } from '@prisma/client';

export class CreateRegularizationDto {
  @IsOptional()
  @IsString()
  employeeId?: string;

  @IsDateString()
  targetDate: string;

  @IsOptional()
  @IsEnum(RegularizationAction)
  action?: RegularizationAction;

  @IsEnum(RegularizationReason)
  reason: RegularizationReason;

  @IsString()
  @MinLength(4)
  details: string;

  @IsOptional()
  @IsDateString()
  arrivalTime?: string;

  @IsOptional()
  @IsDateString()
  departureTime?: string;
}

export class RejectRegularizationDto {
  @IsString()
  @MinLength(3)
  rejectionReason: string;
}
