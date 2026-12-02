import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import {
  ProductionStatus,
  SavIssueType,
  SavResolutionType,
  SavTicketStatus,
} from '@prisma/client';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateSavTicketDto {
  @IsString()
  @IsNotEmpty()
  orderId: string;

  @IsOptional()
  @IsString()
  orderItemId?: string;

  @IsOptional()
  @IsEnum(SavIssueType)
  issueType?: SavIssueType;

  @IsOptional()
  @IsEnum(SavResolutionType)
  resolutionType?: SavResolutionType;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Le motif SAV est obligatoire.' })
  @MaxLength(500)
  reason: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  notes?: string;

  @IsOptional()
  @IsBoolean()
  @Type(() => Boolean)
  isFreeReprint?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  estimatedCost?: number;
}

export class AdvanceSavTicketDto {
  @IsEnum(SavTicketStatus)
  status: SavTicketStatus;

  @IsOptional()
  @IsEnum(ProductionStatus)
  reprintProductionStatus?: ProductionStatus;

  @IsOptional()
  @Transform(trim)
  @IsString()
  notes?: string;
}

export class RejectSavTicketDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Le motif du rejet SAV est obligatoire.' })
  @MaxLength(500)
  reason: string;
}
