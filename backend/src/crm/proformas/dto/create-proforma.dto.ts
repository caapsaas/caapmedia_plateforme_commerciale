import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  IsArray,
  ValidateNested,
  IsEmail,
  IsBoolean,
  IsEnum,
  IsDateString,
  IsObject,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { DiscountType } from '@prisma/client';
import { ProformaTermsDto } from './proforma-terms.dto';

export class ProformaItemDto {
  @IsString()
  @IsNotEmpty()
  productId: string;

  @IsNumber()
  @Min(1)
  quantity: number;

  @IsNumber()
  @Min(0)
  unitPrice: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  discount?: number;

  @IsOptional()
  @IsEnum(DiscountType)
  discountType?: DiscountType;

  @IsOptional()
  @IsNumber()
  @Min(0)
  assemblyPrice?: number;

  @IsOptional()
  @IsObject()
  specValues?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  specSnapshot?: Record<string, unknown>;

  @IsOptional()
  productionStepsJson?: unknown;

  @IsOptional()
  @IsNumber()
  marginPercent?: number;

  @IsString()
  @IsOptional()
  description?: string;
}

export class CreateProformaDto extends ProformaTermsDto {
  @IsString()
  @IsOptional()
  leadId?: string;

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
  @IsNotEmpty()
  items: ProformaItemDto[];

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

  @IsString()
  @IsOptional()
  notes?: string;

  @IsNumber()
  @Min(1)
  @IsOptional()
  validityDays?: number;

  @IsDateString()
  @IsOptional()
  validityDate?: string;
}
