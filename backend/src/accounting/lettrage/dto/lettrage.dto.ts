import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export const LETTRAGE_ACCOUNT_PREFIXES = ['401', '411'] as const;
export type LettrageAccountPrefix = (typeof LETTRAGE_ACCOUNT_PREFIXES)[number];

const MAX_LINES_PER_LETTRAGE = 200;
const MAX_PAGE_SIZE = 100;

export class LetterLinesDto {
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(MAX_LINES_PER_LETTRAGE)
  @IsString({ each: true })
  lineIds!: string[];
}

export class UnletterDto {
  @IsString()
  accountId!: string;

  @IsString()
  lettrageCode!: string;
}

export class OpenItemsQueryDto {
  @IsIn(LETTRAGE_ACCOUNT_PREFIXES)
  accountPrefix!: LettrageAccountPrefix;

  @IsOptional()
  @IsString()
  thirdPartyId?: string;

  @IsOptional()
  @IsString()
  subsidiaryId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  limit?: number;
}

export class AgedBalanceQueryDto {
  @IsIn(LETTRAGE_ACCOUNT_PREFIXES)
  accountPrefix!: LettrageAccountPrefix;

  @IsOptional()
  @IsDateString()
  asOf?: string;

  @IsOptional()
  @IsString()
  subsidiaryId?: string;
}
