import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { InstallmentTrigger } from '@prisma/client';

const MAX_INSTALLMENTS = 12;
const MAX_QUOTES_PER_PROFORMA = 20;
const MAX_DAYS_AFTER_DELIVERY = 365;
const MAX_TERMS_LENGTH = 255;

export class ProformaInstallmentDto {
  @IsString()
  @Length(1, 120)
  label!: string;

  @IsEnum(InstallmentTrigger)
  trigger!: InstallmentTrigger;

  @ValidateIf(
    (row: ProformaInstallmentDto) =>
      row.trigger === InstallmentTrigger.DAYS_AFTER_DELIVERY,
  )
  @IsInt()
  @Min(1)
  @Max(MAX_DAYS_AFTER_DELIVERY)
  days?: number;

  @ValidateIf(
    (row: ProformaInstallmentDto) => row.trigger === InstallmentTrigger.ON_DATE,
  )
  @IsDateString()
  dueDate?: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(100)
  percent!: number;
}

/** Conditions commerciales et échéancier, communs à la création et à la modification. */
export class ProformaTermsDto {
  @IsOptional()
  @IsString()
  @MaxLength(MAX_TERMS_LENGTH)
  deliveryTerms?: string;

  @IsOptional()
  @IsString()
  @MaxLength(MAX_TERMS_LENGTH)
  paymentTerms?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_INSTALLMENTS)
  @ValidateNested({ each: true })
  @Type(() => ProformaInstallmentDto)
  installments?: ProformaInstallmentDto[];
}

/** Proforma regroupant des devis validés d'un même client. */
export class CreateProformaFromQuotesDto extends ProformaTermsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_QUOTES_PER_PROFORMA)
  @ArrayUnique()
  @IsString({ each: true })
  quoteIds!: string[];

  @IsOptional()
  @IsInt()
  @Min(1)
  validityDays?: number;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsBoolean()
  applyAir?: boolean;

  @IsOptional()
  @IsBoolean()
  applyVatWithholding?: boolean;
}
