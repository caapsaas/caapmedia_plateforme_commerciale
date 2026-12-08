import { PartialType } from '@nestjs/mapped-types';
import { CostPostKind } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const MAX_RATE = 1_000_000_000;
const MAX_POSTS_IN_ORDER = 500;

export class CreateCostPostDto {
  @IsOptional()
  @IsString()
  @MaxLength(30)
  code?: string | null;

  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  label!: string;

  @IsEnum(CostPostKind)
  kind!: CostPostKind;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  unitLabel?: string | null;

  @IsOptional()
  @IsString()
  materialItemId?: string | null;

  @IsOptional()
  @IsString()
  equipmentId?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  displayOrder?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateCostPostDto extends PartialType(CreateCostPostDto) {}

export class SetCostPostRateDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Max(MAX_RATE)
  rate!: number;
}

export class ReorderCostPostsDto {
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(MAX_POSTS_IN_ORDER)
  @IsString({ each: true })
  ids!: string[];
}
