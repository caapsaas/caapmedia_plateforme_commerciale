import { Type } from 'class-transformer';
import { CreditNoteSettlementMode, CreditNoteType } from '@prisma/client';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/pagination/dto/pagination-query.dto';

export class CreateCreditNoteItemDto {
  @IsOptional()
  @IsString()
  invoiceItemId?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsInt()
  @Min(1)
  quantity: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  unitPrice: number;
}

export class CreateCreditNoteDto {
  @IsString()
  @IsNotEmpty()
  invoiceId: string;

  @IsEnum(CreditNoteType)
  type: CreditNoteType;

  @IsString()
  @Length(3, 500)
  reason: string;

  @IsEnum(CreditNoteSettlementMode)
  settlementMode: CreditNoteSettlementMode;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount?: number;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateCreditNoteItemDto)
  items?: CreateCreditNoteItemDto[];
}

export class ApproveCreditNoteDto {
  @IsOptional()
  @IsString()
  treasuryAccountId?: string;
}

export class FindCreditNotesDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  invoiceId?: string;

  @IsOptional()
  @IsString()
  orderId?: string;
}
