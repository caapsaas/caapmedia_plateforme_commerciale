import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsArray,
  ArrayMaxSize,
  ArrayMinSize,
  IsInt,
  IsNotEmpty,
  IsEnum,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  MAX_LINES,
  MAX_MARGIN,
  QuoteCostLineDto,
} from '../../../crm/quotes/dto/quote.dto';
import { CustomerPaymentMethod, DiscountType } from '@prisma/client';

class DirectSaleProductionStepDto {
  @IsString()
  @IsNotEmpty()
  equipmentId: string;

  @IsString()
  @IsNotEmpty()
  equipmentNameSnapshot: string;

  @IsInt()
  @Min(1)
  stepOrder: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  estimatedTimeHours: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  hourlyRateSnapshot: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  calculatedCost: number;
}

class DirectSaleProductionSummaryDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  totalProductionCost: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  marginPercent: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  finalPrice: number;
}

class DirectSaleItemDto {
  @IsString()
  @IsNotEmpty()
  productId: string;

  @IsInt()
  @Min(1)
  quantity: number;

  @IsString()
  @IsNotEmpty()
  productName: string;

  // Prix négocié pour cette vente au comptoir (jamais tiré du catalogue).
  @IsNumber()
  @Min(0)
  unitPrice: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  discount?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  assemblyPrice?: number;

  // Spécifications techniques saisies au comptoir (Chantier 5), validées
  // côté serveur contre la définition du service — voir sales.service.ts.
  @IsOptional()
  @IsObject()
  specValues?: Record<string, unknown>;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DirectSaleProductionStepDto)
  productionSteps?: DirectSaleProductionStepDto[];

  @IsOptional()
  @ValidateNested()
  @Type(() => DirectSaleProductionSummaryDto)
  productionSummary?: DirectSaleProductionSummaryDto;

  // Postes de coût (lot 2) : recalculés serveur, devis converti par ligne.
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_LINES)
  @ValidateNested({ each: true })
  @Type(() => QuoteCostLineDto)
  costLines?: QuoteCostLineDto[];

  @ValidateIf((item: DirectSaleItemDto) => item.costLines !== undefined)
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(MAX_MARGIN)
  marginPercent?: number;
}

export class CreateDirectSaleDto {
  @IsNotEmpty()
  @IsString()
  customerId: string;

  @IsNotEmpty()
  @IsEnum(CustomerPaymentMethod)
  paymentMethod: CustomerPaymentMethod;

  @IsOptional()
  @IsString()
  bankAccountId?: string;

  @IsOptional()
  @IsString()
  cashRegisterId?: string;

  @IsOptional()
  @IsString()
  transactionReference?: string;

  @IsOptional()
  applyTax?: boolean;

  @IsBoolean()
  @IsOptional()
  applyAir?: boolean;

  @IsBoolean()
  @IsOptional()
  applyVatWithholding?: boolean;

  // Remise globale panier (montant FCFA ou pourcentage), appliquée après les remises ligne.
  @IsOptional()
  @IsNumber()
  @Min(0)
  globalDiscount?: number;

  @IsOptional()
  @IsEnum(DiscountType)
  globalDiscountType?: DiscountType;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DirectSaleItemDto)
  items: DirectSaleItemDto[];
}
