import {
  IsArray,
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class PricingTierItemDto {
  @IsInt()
  @Min(1)
  minQuantity: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  unitPrice: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  label?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ReplacePricingTiersDto {
  @IsOptional()
  @IsString()
  subsidiaryId?: string | null;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PricingTierItemDto)
  tiers: PricingTierItemDto[];
}
