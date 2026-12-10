import {
  Controller,
  Post,
  Body,
  Patch,
  Delete,
  Get,
  Query,
  Param,
  Request,
  UseGuards,
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { SubsidiaryService } from '../subsidiaries/subsidiaries.service';
import { JwtAuthGuard } from '../../auth/jwt/jwt.guard';
import { RoleGuard } from '../../auth/role/role.guard';
import { Roles } from '../../auth/role/role.decorator';
import {
  Matches,
  IsString,
  IsEmail,
  IsOptional,
  IsNumber,
  IsBoolean,
  Min,
  Max,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { SUBSIDIARY_CODE_PATTERN } from './subsidiary-code';
import { UserRole } from '@prisma/client';
import { PaginationQueryDto } from '../../pagination/dto/pagination-query.dto';

class CreateSubsidiaryDto {
  @IsString()
  subsidiaryName: string;

  @IsOptional()
  @IsString()
  logoSvg?: string;

  @IsString()
  address: string;

  @IsString()
  phone: string;

  @IsEmail()
  email: string;

  @IsString()
  niu: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  legalName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  brandName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  activityLine1?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  activityLine2?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  documentPhone?: string;

  // Chaîne vide acceptée : elle efface l'e-mail des documents.
  @IsOptional()
  @ValidateIf((dto: { documentEmail?: string }) => !!dto.documentEmail)
  @IsEmail()
  @MaxLength(255)
  documentEmail?: string;

  @IsOptional()
  @IsString()
  taxCenter?: string;

  @IsOptional()
  @IsString()
  taxRegime?: string;

  @IsOptional()
  @Matches(SUBSIDIARY_CODE_PATTERN, {
    message: 'Le code doit contenir 2 à 5 majuscules ou chiffres.',
  })
  code?: string;

  @IsString()
  rccm: string;

  @IsString()
  bankName: string;

  @IsString()
  accountNumber: string;

  @IsString()
  swiftCode: string;

  @IsNumber()
  @Min(0)
  shareCapital: number;

  // Taux d'IS (impôt sur les sociétés), fraction 0-1 — ex. 0.30 pour 30%.
  // Distinct de la TVA (module taxes), utilisé dans le compte de résultat.
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  taxRate?: number;

  @IsOptional()
  @IsBoolean()
  isHeadquarter?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  expenseBoxUnitLimit?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  expenseBoxImprestCeiling?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  safeMakerCheckerThreshold?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(10)
  @Max(50000)
  geofenceRadius?: number;

  @IsOptional()
  @IsNumber()
  @Min(20)
  @Max(2000)
  maxGpsAccuracyMeters?: number;

  @IsOptional()
  @IsBoolean()
  attendanceRequirePin?: boolean;

  @IsOptional()
  @IsBoolean()
  attendanceRequireGeofence?: boolean;

  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/, {
    message: 'L’heure de début doit être au format HH:mm.',
  })
  attendanceStartTime?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(120)
  lateToleranceMinutes?: number;
}

class UpdateSubsidiaryDto {
  @IsOptional()
  @IsString()
  subsidiaryName?: string;

  @IsOptional()
  @IsString()
  logoSvg?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  niu?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  legalName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  brandName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  activityLine1?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  activityLine2?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  documentPhone?: string;

  // Chaîne vide acceptée : elle efface l'e-mail des documents.
  @IsOptional()
  @ValidateIf((dto: { documentEmail?: string }) => !!dto.documentEmail)
  @IsEmail()
  @MaxLength(255)
  documentEmail?: string;

  @IsOptional()
  @IsString()
  taxCenter?: string;

  @IsOptional()
  @IsString()
  taxRegime?: string;

  @IsOptional()
  @Matches(SUBSIDIARY_CODE_PATTERN, {
    message: 'Le code doit contenir 2 à 5 majuscules ou chiffres.',
  })
  code?: string;

  @IsOptional()
  @IsString()
  rccm?: string;

  @IsOptional()
  @IsString()
  bankName?: string;

  @IsOptional()
  @IsString()
  accountNumber?: string;

  @IsOptional()
  @IsString()
  swiftCode?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  shareCapital?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  taxRate?: number;

  @IsOptional()
  @IsBoolean()
  isHeadquarter?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  expenseBoxUnitLimit?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  expenseBoxImprestCeiling?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  safeMakerCheckerThreshold?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(10)
  @Max(50000)
  geofenceRadius?: number;

  @IsOptional()
  @IsNumber()
  @Min(20)
  @Max(2000)
  maxGpsAccuracyMeters?: number;

  @IsOptional()
  @IsBoolean()
  attendanceRequirePin?: boolean;

  @IsOptional()
  @IsBoolean()
  attendanceRequireGeofence?: boolean;

  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/, {
    message: 'L’heure de début doit être au format HH:mm.',
  })
  attendanceStartTime?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(120)
  lateToleranceMinutes?: number;
}

class SearchSubsidiariesDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  subsidiaryName?: string;

  @IsOptional()
  @IsEmail()
  email?: string;
}

@Controller('subsidiaries')
export class SubsidiaryController {
  constructor(private subsidiaryService: SubsidiaryService) {}

  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.SUPER_ADMIN)
  @Post()
  async createSubsidiary(@Body() dto: CreateSubsidiaryDto, @Request() req) {
    return this.subsidiaryService.createSubsidiary(dto, req.user);
  }

  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.SUPER_ADMIN)
  @Patch(':id')
  async updateSubsidiary(
    @Param('id') id: string,
    @Body() dto: UpdateSubsidiaryDto,
    @Request() req,
  ) {
    return this.subsidiaryService.updateSubsidiary(id, dto, req.user);
  }

  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.SUPER_ADMIN)
  @UseInterceptors(
    FileInterceptor('logo', { limits: { fileSize: 5 * 1024 * 1024 } }),
  )
  @Post(':id/logo')
  async uploadLogo(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Request() req,
  ) {
    return this.subsidiaryService.uploadLogo(id, file, req.user);
  }

  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.SUPER_ADMIN)
  @Delete(':id')
  async deleteSubsidiary(@Param('id') id: string, @Request() req) {
    return this.subsidiaryService.deleteSubsidiary(id, req.user);
  }

  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(
    UserRole.ADMIN,
    UserRole.SUPER_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.FINANCIAL_DIRECTOR,
  )
  @Get()
  async getAllSubsidiaries(
    @Request() req,
    @Query() paginationQuery: PaginationQueryDto,
  ) {
    return this.subsidiaryService.getAllSubsidiaries(req.user, paginationQuery);
  }

  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.HR_MANAGER)
  @Get('search')
  async searchSubsidiaries(
    @Query() query: SearchSubsidiariesDto,
    @Request() req,
  ) {
    return this.subsidiaryService.searchSubsidiaries(query, req.user);
  }
}
