import {
  IsString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  MaxLength,
} from 'class-validator';
import {
  DocumentCategory,
  DocumentConfidentiality,
  DocumentStatus,
} from '@prisma/client';

export class CreateCompanyDocumentDto {
  @IsNotEmpty()
  @IsString()
  documentName: string;

  @IsEnum(DocumentCategory)
  category: DocumentCategory;

  @IsEnum(DocumentStatus)
  status: DocumentStatus;

  @IsOptional()
  @IsEnum(DocumentConfidentiality)
  confidentiality?: DocumentConfidentiality;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  changeNote?: string;

  @IsOptional()
  @IsString()
  subsidiaryId?: string;
}
