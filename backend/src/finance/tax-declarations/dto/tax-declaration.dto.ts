import { Type } from 'class-transformer';
import {
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const FIRST_YEAR = 2000;
const LAST_YEAR = 2100;
const MONTHS_IN_YEAR = 12;
const AMOUNT_DECIMALS = 2;

export class DeclarationPeriodDto {
  @Type(() => Number)
  @IsInt()
  @Min(FIRST_YEAR)
  @Max(LAST_YEAR)
  year!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MONTHS_IN_YEAR)
  month!: number;

  @IsOptional()
  @IsString()
  subsidiaryId?: string;
}

export class ListDeclarationsQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(FIRST_YEAR)
  @Max(LAST_YEAR)
  year!: number;

  @IsOptional()
  @IsString()
  subsidiaryId?: string;
}

export class TeledeclareDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  declarationNumber!: string;
}

export class PayDeclarationDto {
  /** Absent si rien n'est à décaisser (crédit de TVA, montant nul). */
  @IsOptional()
  @IsString()
  treasuryAccountId?: string;

  @IsDateString()
  transactionDate!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  reference?: string;

  /** Pénalité de retard figurant sur l'avis de l'administration. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: AMOUNT_DECIMALS })
  @Min(0)
  penaltyAmount?: number;
}
