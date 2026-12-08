import { plainToInstance, Transform, Type } from 'class-transformer';
import {
  IsArray,
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsDateString,
  IsUUID,
  IsEmail,
  Length,
  Matches,
  ValidateIf,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsEnum,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  MAX_LINES,
  MAX_MARGIN,
  QuoteCostLineDto,
} from '../../../crm/quotes/dto/quote.dto';
import { OrderSource, DiscountType } from '@prisma/client';
import { OrderStatus, CustomerPaymentMethod } from '@prisma/client';
import { ProductionStatus } from '@prisma/client';

class CreateProductOptionDto {
  @IsString()
  @IsNotEmpty()
  optionType: string;

  @IsString()
  @IsNotEmpty()
  optionValue: string;
}

// Étape de production soumise par le commercial pour une ligne de service.
export class CreateProductionStepDto {
  @IsString()
  @IsNotEmpty()
  equipmentId: string;

  @IsString()
  @IsNotEmpty()
  equipmentNameSnapshot: string;

  @IsInt()
  @Min(1)
  stepOrder: number;

  // Temps estimé en heures décimales (ex : 1.5 = 1h30).
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  estimatedTimeHours: number;

  // Coût horaire figé au moment de la commande.
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  hourlyRateSnapshot: number;

  // Coût calculé figé : estimatedTimeHours × hourlyRateSnapshot.
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  calculatedCost: number;
}

// Résumé financier soumis par le commercial pour une ligne de service.
export class CreateProductionSummaryDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  totalProductionCost: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  marginPercent: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  finalPrice: number;
}

class CreateOrderItemDto {
  @IsString()
  @IsNotEmpty()
  productId: string;

  @IsInt()
  @Min(1)
  quantity: number;

  // Pour les services : prix = finalPrice calculé par le module coût de production.
  // Pour les produits stock : prix négocié manuellement.
  @IsNumber()
  @Min(0)
  unitPrice: number;

  // Remise négociée sur cette ligne (montant, pas %), figée historiquement avec le total.
  @IsOptional()
  @IsNumber()
  @Min(0)
  discount?: number;

  // Prix d'assemblage (montant, pas %) — pour certains services, coût de
  // finition/assemblage facturé après la production, saisi par le commercial
  // à la commande, distinct du prix unitaire et du workflow de production.
  @IsOptional()
  @IsNumber()
  @Min(0)
  assemblyPrice?: number;

  @IsOptional()
  @IsString()
  designFileName?: string;

  @IsOptional()
  @IsString()
  designFileUrl?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateProductOptionDto)
  options?: CreateProductOptionDto[];

  // Valeurs des spécifications techniques du produit (Chantier 5) —
  // { technicalKey: valeur }, validées server-side contre la définition du produit.
  @IsOptional()
  @IsObject()
  specValues?: Record<string, unknown>;

  // Coût de production (services uniquement) — optionnel.
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateProductionStepDto)
  productionSteps?: CreateProductionStepDto[];

  @IsOptional()
  @ValidateNested()
  @Type(() => CreateProductionSummaryDto)
  productionSummary?: CreateProductionSummaryDto;

  // Postes de coût (lot 2) : le serveur recalcule tout, crée un devis converti
  // et en dérive productionSteps/productionSummary (ceux envoyés sont ignorés).
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_LINES)
  @ValidateNested({ each: true })
  @Type(() => QuoteCostLineDto)
  costLines?: QuoteCostLineDto[];

  @ValidateIf((item: CreateOrderItemDto) => item.costLines !== undefined)
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(MAX_MARGIN)
  marginPercent?: number;
}

export class OccasionalOrderCustomerDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(1, 255)
  name: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(7, 30)
  @Matches(/^\+?[0-9 ()-]+$/)
  phone: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() || undefined : value,
  )
  @IsEmail()
  @Length(1, 255)
  email?: string;
}

export class CreateOrderBySalesRepDto {
  @ValidateIf(
    (dto: CreateOrderBySalesRepDto) =>
      !dto.occasionalCustomer || dto.customerId !== undefined,
  )
  @IsString()
  @IsNotEmpty()
  customerId?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return value;
    try {
      return plainToInstance(
        OccasionalOrderCustomerDto,
        JSON.parse(value) as object,
      );
    } catch {
      return value;
    }
  })
  @IsObject()
  @ValidateNested()
  @Type(() => OccasionalOrderCustomerDto)
  occasionalCustomer?: OccasionalOrderCustomerDto;

  @ValidateIf((dto: CreateOrderBySalesRepDto) => !dto.occasionalCustomer)
  @IsString()
  @IsNotEmpty()
  customerName: string;

  @IsString()
  @IsNotEmpty()
  paymentDueDate: string;

  @IsNotEmpty()
  @IsEnum(CustomerPaymentMethod)
  paymentMethod: CustomerPaymentMethod;

  @IsOptional()
  @IsString()
  opportunityId?: string;

  @IsNotEmpty()
  @IsEnum(OrderSource)
  source: OrderSource;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateOrderItemDto)
  items: CreateOrderItemDto[];

  // Applique ou non la TVA (taux par défaut configuré dans le module taxes) à
  // cette commande — décidé par le commercial au moment de la création.
  // Défaut à true : la TVA est appliquée sauf décision explicite contraire.
  @IsOptional()
  @IsBoolean()
  @Type(() => Boolean)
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
  @Type(() => Number)
  globalDiscount?: number;

  @IsOptional()
  @IsEnum(DiscountType)
  globalDiscountType?: DiscountType;
}

export class RecordPaymentDto {
  @IsNumber()
  @Min(0.01)
  amount: number;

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
}

class ReceivableAllocationDto {
  @IsString()
  @IsNotEmpty()
  orderId: string;

  @IsNumber()
  @Min(0.01)
  amount: number;
}

export class SettleReceivablesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique((item: ReceivableAllocationDto | null) => item?.orderId)
  @ValidateNested({ each: true })
  @Type(() => ReceivableAllocationDto)
  allocations: ReceivableAllocationDto[];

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
}

class DeliveryLineDto {
  @IsString()
  @IsNotEmpty()
  orderItemId: string;

  @IsInt()
  @Min(1)
  deliveredQuantity: number;

  @IsInt()
  @Min(0)
  packageCount: number;
}

export class RecordOrderDeliveryDto {
  @IsUUID('4')
  id: string;

  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  deliveredOn: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique((line: DeliveryLineDto | null) => line?.orderItemId)
  @ValidateNested({ each: true })
  @Type(() => DeliveryLineDto)
  lines: DeliveryLineDto[];
}

export class UpdateOrderStatusDto {
  @IsEnum(OrderStatus)
  @IsNotEmpty()
  status: OrderStatus;

  @IsOptional()
  @ValidateNested()
  @IsObject()
  @Type(() => RecordOrderDeliveryDto)
  delivery?: RecordOrderDeliveryDto;

  @ValidateIf(
    (dto: UpdateOrderStatusDto) => dto.status === OrderStatus.CANCELLED,
  )
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 1000)
  cancellationReason?: string;
}

export class updateProductionStatusDto {
  @IsEnum(ProductionStatus)
  @IsNotEmpty()
  productionStatus: ProductionStatus;
}
