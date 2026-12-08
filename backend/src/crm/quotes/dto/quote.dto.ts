import { CostPostKind, QuoteStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/pagination/dto/pagination-query.dto';

export const MAX_LINES = 60;
const MAX_AMOUNT = 1_000_000_000;
const MAX_QUANTITY = 100_000_000;
export const MAX_MARGIN = 999;
const MAX_HOURS = 10_000;

export class QuoteCostLineDto {
  @IsOptional()
  @IsString()
  costPostId?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  label!: string;

  @IsEnum(CostPostKind)
  kind!: CostPostKind;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  unitLabel?: string;

  @IsOptional()
  @IsString()
  materialItemId?: string;

  @IsOptional()
  @IsString()
  packagingUnitId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0.0001)
  @Max(MAX_QUANTITY)
  piecesPerSheet?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  wastePercent?: number;

  @IsOptional()
  @IsString()
  equipmentId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(MAX_HOURS)
  hours?: number;

  /** Ignoré sur une ligne matière avec poses : le serveur la calcule. */
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Max(MAX_QUANTITY)
  quantity?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Max(MAX_QUANTITY)
  multiplier?: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Max(MAX_AMOUNT)
  rate!: number;
}

export class QuoteInputDto {
  @IsOptional()
  @IsString()
  contactId?: string;

  @IsOptional()
  @IsString()
  leadId?: string;

  @IsOptional()
  @IsString()
  opportunityId?: string;

  @IsOptional()
  @IsString()
  quoteRequestId?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  clientName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  clientCompany?: string;

  @IsOptional()
  @ValidateIf((dto: QuoteInputDto) => !!dto.clientEmail)
  @IsEmail()
  @MaxLength(255)
  clientEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  clientPhone?: string;

  @IsString()
  @IsNotEmpty()
  serviceItemId!: string;

  @IsOptional()
  @IsObject()
  specValues?: Record<string, unknown>;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_QUANTITY)
  quantity!: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(MAX_MARGIN)
  marginPercent!: number;

  @IsOptional()
  @IsBoolean()
  applyTax?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsArray()
  @ArrayMaxSize(MAX_LINES)
  @ValidateNested({ each: true })
  @Type(() => QuoteCostLineDto)
  costLines!: QuoteCostLineDto[];
}

export class QuoteListQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(QuoteStatus)
  status?: QuoteStatus;
}
