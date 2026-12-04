import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

const MAX_STATEMENT_LINES_PER_IMPORT = 500;
const MAX_MATCHED_ENTRY_LINES = 100;
const AMOUNT_DECIMALS = 2;

export class CreateBankReconciliationDto {
  @IsString()
  treasuryAccountId!: string;

  @IsDateString()
  periodStart!: string;

  @IsDateString()
  periodEnd!: string;

  @IsNumber({ maxDecimalPlaces: AMOUNT_DECIMALS })
  statementOpeningBalance!: number;

  @IsNumber({ maxDecimalPlaces: AMOUNT_DECIMALS })
  statementClosingBalance!: number;
}

export class StatementLineDto {
  @IsDateString()
  operationDate!: string;

  @IsString()
  @MaxLength(255)
  label!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  reference?: string;

  /** Positif = crédit en faveur de l'entreprise (encaissement). */
  @IsNumber({ maxDecimalPlaces: AMOUNT_DECIMALS })
  amount!: number;
}

export class AddStatementLinesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_STATEMENT_LINES_PER_IMPORT)
  @ValidateNested({ each: true })
  @Type(() => StatementLineDto)
  lines!: StatementLineDto[];
}

export class MatchStatementLineDto {
  @IsString()
  statementLineId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_MATCHED_ENTRY_LINES)
  @IsString({ each: true })
  entryLineIds!: string[];
}
