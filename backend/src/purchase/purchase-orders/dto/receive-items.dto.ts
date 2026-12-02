import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  PurchaseNonConformityAction,
  PurchaseNonConformityIssue,
} from '@prisma/client';

export class ReceiveItemDto {
  @IsString()
  purchaseOrderItemId: string;

  @IsInt()
  @Min(0)
  quantityReceived: number;
}

export class ReceiveNonConformityDto {
  @IsString()
  purchaseOrderItemId: string;

  @IsInt()
  @Min(1)
  quantityRejected: number;

  @IsEnum(PurchaseNonConformityIssue)
  issueType: PurchaseNonConformityIssue;

  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason: string;

  @IsEnum(PurchaseNonConformityAction)
  actionTaken: PurchaseNonConformityAction;

  @IsOptional()
  @IsBoolean()
  createCreditNote?: boolean;
}

export class ReceiveItemsDto {
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReceiveItemDto)
  items?: ReceiveItemDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReceiveNonConformityDto)
  nonConformities?: ReceiveNonConformityDto[];
}

export class CloseRemainderDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason: string;
}
