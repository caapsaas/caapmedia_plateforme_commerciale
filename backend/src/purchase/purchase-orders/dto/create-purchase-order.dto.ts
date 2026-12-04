import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaymentTerms, PurchaseOrderStatus } from '@prisma/client';

class CreatePurchaseOrderItemDto {
  @IsString()
  @IsNotEmpty()
  productId: string;

  @IsInt()
  @Min(1)
  quantity: number;

  @IsNumber()
  @Min(0)
  purchasePrice: number;

  // Unité dans laquelle "quantity" est exprimée (Chantier 2) — absente =
  // unité de base du produit. La conversion se fait automatiquement à la
  // réception (voir PurchaseOrdersService.receiveItems), jamais ici.
  // Unit.id est un id préfixé custom (UNT-xxx), jamais un UUID.
  @IsString()
  @IsOptional()
  purchaseUnitId?: string;
}

export class CreatePurchaseOrderDto {
  @IsString()
  @IsNotEmpty()
  supplierId: string;

  @IsDateString()
  @IsNotEmpty()
  expectedDeliveryDate: string;

  @IsEnum(PaymentTerms)
  @IsNotEmpty()
  paymentTerms: PaymentTerms;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreatePurchaseOrderItemDto)
  items: CreatePurchaseOrderItemDto[];

  /** TVA sur la facture fournisseur ; par défaut, réglage de la filiale. */
  @IsOptional()
  @IsBoolean()
  applyTax?: boolean;
}

export class UpdatePurchaseOrderStatusDto {
  @IsEnum(PurchaseOrderStatus)
  @IsNotEmpty()
  status: PurchaseOrderStatus;
}

// RecordPurchasePaymentDto retiré : le paiement d'un bon de commande passe
// désormais exclusivement par DebtsService.paySupplierDebt (voir
// purchase-orders.service.ts).
