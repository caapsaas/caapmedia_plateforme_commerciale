import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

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
