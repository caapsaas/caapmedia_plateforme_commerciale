import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { ProductionPauseReason, ProductionStatus } from '@prisma/client';

const MAX_REASON_LENGTH = 500;
const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class WaiveDepositDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Le motif est obligatoire.' })
  @MaxLength(MAX_REASON_LENGTH)
  reason: string;
}

export class MarginDecisionDto extends WaiveDepositDto {
  @IsBoolean()
  approved: boolean;
}

export class BatResponseDto {
  @IsBoolean()
  approved: boolean;

  // Version réellement consultée : empêche de valider un BAT remplacé entre-temps.
  @IsString()
  @IsNotEmpty()
  batFileUrl: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(MAX_REASON_LENGTH)
  reason?: string;
}

export class OrderRevisionDto extends WaiveDepositDto {}

export class DemoteProductionDto extends WaiveDepositDto {
  @IsEnum(ProductionStatus)
  productionStatus: ProductionStatus;
}

export class PauseOrderDto extends WaiveDepositDto {
  @IsEnum(ProductionPauseReason)
  pauseReasonType: ProductionPauseReason;
}

export class ResumeOrderDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(MAX_REASON_LENGTH)
  note?: string;
}

export class ReassignStepMachineDto extends WaiveDepositDto {
  @IsString()
  @IsNotEmpty()
  orderItemStepId: string;

  @IsString()
  @IsNotEmpty()
  newEquipmentId: string;
}
