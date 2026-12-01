import { plainToInstance, Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';

export class PublicQuoteItemDto {
  @IsString()
  @IsNotEmpty()
  productId: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity: number;

  @IsOptional()
  @Transform(({ value }) => {
    if (typeof value === 'string') {
      try {
        return JSON.parse(value);
      } catch {
        return undefined;
      }
    }
    return value;
  })
  @IsObject()
  specValues?: Record<string, unknown>;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  designFileIndex?: number;

  @IsOptional()
  @IsString()
  designFileName?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class PublicQuoteRequestDto {
  @IsString()
  @IsNotEmpty({ message: 'Le nom est requis.' })
  leadName: string;

  @IsString()
  @IsNotEmpty({ message: "Le nom de l'entreprise est requis." })
  company: string;

  @IsEmail({}, { message: "L'adresse email doit être valide." })
  @IsNotEmpty({ message: "L'adresse email est requise." })
  email: string;

  @IsString()
  @IsNotEmpty({ message: 'Le numéro de téléphone est requis.' })
  phone: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined || value === null || value === '') {
      return undefined;
    }
    let parsed: unknown = value;
    if (typeof value === 'string') {
      try {
        parsed = JSON.parse(value);
      } catch {
        return [];
      }
    }
    if (!Array.isArray(parsed)) {
      return [];
    }
    // Convertir explicitement en instances DTO pour que ValidationPipe(whitelist)
    // conserve productId, quantity, etc. apres JSON.parse sur multipart/form-data.
    return parsed.map((entry) =>
      entry instanceof PublicQuoteItemDto
        ? entry
        : plainToInstance(PublicQuoteItemDto, entry, {
            enableImplicitConversion: true,
          }),
    );
  })
  @IsArray()
  @ValidateNested({ each: true })
  items?: PublicQuoteItemDto[];
}

export const QUOTE_REQUEST_STATUSES = [
  'NEW',
  'IN_PROGRESS',
  'QUOTED',
  'ARCHIVED',
] as const;

export class UpdateQuoteRequestStatusDto {
  @IsString()
  @IsIn(QUOTE_REQUEST_STATUSES)
  status: (typeof QUOTE_REQUEST_STATUSES)[number];
}
