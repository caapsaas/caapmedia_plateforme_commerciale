import { IsString, IsEnum, IsOptional, MaxLength } from 'class-validator';
import {
  DocumentCategory,
  DocumentConfidentiality,
  DocumentStatus,
} from '@prisma/client';

export class UpdateCompanyDocumentDto {
  @IsOptional()
  @IsString()
  documentName?: string;

  @IsOptional()
  @IsEnum(DocumentCategory)
  category?: DocumentCategory;

  @IsOptional()
  @IsEnum(DocumentStatus)
  status?: DocumentStatus;

  @IsOptional()
  @IsEnum(DocumentConfidentiality)
  confidentiality?: DocumentConfidentiality;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  changeNote?: string;
}
