import { OmitType, PartialType } from '@nestjs/mapped-types';
import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

export class CreateTaxRegimeDto {
  @Matches(/^[A-Z0-9_]{2,30}$/, {
    message:
      'Le code doit contenir 2 à 30 caractères : majuscules, chiffres ou _.',
  })
  code: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name: string;

  @IsOptional()
  @IsString()
  airTaxRateId?: string | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

// Le code est référencé par les filiales : il ne change plus après création.
export class UpdateTaxRegimeDto extends PartialType(
  OmitType(CreateTaxRegimeDto, ['code'] as const),
) {}

export class UpdateTaxSettingDto {
  @IsBoolean()
  isEnabled: boolean;

  @IsOptional()
  @IsString()
  subsidiaryId?: string;
}
