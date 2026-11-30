import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { OmitType, PartialType } from '@nestjs/mapped-types';
import { TaxKind } from '@prisma/client';

export class CreateTaxDto {
  @IsString()
  @IsNotEmpty()
  taxRatesName: string;

  @IsEnum(TaxKind)
  kind: TaxKind;

  @IsNumber()
  @Min(0)
  @Max(1) // Fraction : 0.05 pour 5 %
  rate: number;

  @IsBoolean()
  @IsOptional()
  isDefault?: boolean;

  @IsString()
  @IsOptional()
  description?: string;
}

// Changer le type d'un taux déjà utilisé fausserait les documents et régimes liés.
export class UpdateTaxDto extends PartialType(
  OmitType(CreateTaxDto, ['kind'] as const),
) {}
