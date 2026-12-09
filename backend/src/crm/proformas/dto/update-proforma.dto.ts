import {
  IsString,
  IsOptional,
  IsNumber,
  IsArray,
  ValidateNested,
  IsEmail,
  IsBoolean,
  IsEnum,
  IsDateString,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { DiscountType } from '@prisma/client';
import { ProformaTermsDto } from './proforma-terms.dto';
import { ProformaItemDto } from './create-proforma.dto';

export class UpdateProformaDto extends ProformaTermsDto {
  @IsString()
  @IsOptional()
  opportunityId?: string;

  @IsString()
  @IsOptional()
  contactId?: string;

  @IsString()
  @IsOptional()
  clientName?: string;

  @IsEmail()
  @IsOptional()
  clientEmail?: string;

  @IsString()
  @IsOptional()
  clientPhone?: string;

  @IsString()
  @IsOptional()
  clientCompany?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ProformaItemDto)
  @IsOptional()
  items?: ProformaItemDto[];

  @IsBoolean()
  @IsOptional()
  applyTax?: boolean;

  @IsBoolean()
  @IsOptional()
  applyAir?: boolean;

  @IsBoolean()
  @IsOptional()
  applyVatWithholding?: boolean;

  @IsNumber()
  @Min(0)
  @IsOptional()
  globalDiscount?: number;

  @IsEnum(DiscountType)
  @IsOptional()
  globalDiscountType?: DiscountType;

  @IsNumber()
  @Min(1)
  @IsOptional()
  validityDays?: number;

  @IsDateString()
  @IsOptional()
  validityDate?: string;

  @IsString()
  @IsOptional()
  notes?: string;
}
