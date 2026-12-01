import {
  IsNumber,
  IsOptional,
  IsBoolean,
  IsInt,
  Min,
  Max,
} from 'class-validator';

export class UpsertCommercialParamsDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  minMarginPercent: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  maxMarginPercent: number;

  @IsOptional()
  @IsBoolean()
  depositEnabled?: boolean;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  defaultDepositPercent?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  proformaDefaultValidityDays?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(2000)
  productionSlaHours?: number;

  @IsOptional()
  @IsBoolean()
  enforceMarginBlock?: boolean;
}
