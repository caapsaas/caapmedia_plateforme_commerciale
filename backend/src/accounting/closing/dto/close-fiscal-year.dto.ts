import { IsNumber, IsOptional, Min } from 'class-validator';

const AMOUNT_DECIMALS = 2;

/** Affectation d'un bénéfice ; le reliquat va en report à nouveau. */
export class CloseFiscalYearDto {
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: AMOUNT_DECIMALS })
  @Min(0)
  legalReserve?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: AMOUNT_DECIMALS })
  @Min(0)
  dividends?: number;
}
