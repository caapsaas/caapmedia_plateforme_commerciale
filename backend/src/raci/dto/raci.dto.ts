import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { RaciAdviceChoice, RaciProjectStatus, RaciRole } from '@prisma/client';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class RaciAssignmentInputDto {
  @IsString()
  @IsNotEmpty()
  userId: string;

  @IsEnum(RaciRole)
  role: RaciRole;
}

export class RaciStepInputDto {
  @IsInt()
  @Min(1)
  stepOrder: number;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  description?: string;

  @IsOptional()
  @IsBoolean()
  @Type(() => Boolean)
  isFinancialControl?: boolean;

  @IsOptional()
  @IsBoolean()
  @Type(() => Boolean)
  blockingConsultation?: boolean;

  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => RaciAssignmentInputDto)
  assignments: RaciAssignmentInputDto[];
}

export class RaciTemplateStepDto {
  @IsInt()
  @Min(1)
  stepOrder: number;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  description?: string;

  @IsOptional()
  @IsBoolean()
  @Type(() => Boolean)
  isFinancialControl?: boolean;

  @IsOptional()
  @IsBoolean()
  @Type(() => Boolean)
  blockingConsultation?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Type(() => Number)
  defaultDurationDays?: number;

  @IsOptional()
  suggestedRolesJson?: Record<string, string[]>;
}

export class CreateRaciTemplateDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  category?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  subsidiaryId?: string | null;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => RaciTemplateStepDto)
  steps: RaciTemplateStepDto[];
}

export class UpdateRaciTemplateDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  category?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  description?: string;

  @IsOptional()
  @IsBoolean()
  @Type(() => Boolean)
  isActive?: boolean;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RaciTemplateStepDto)
  steps?: RaciTemplateStepDto[];
}

export class CreateRaciProjectDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @IsOptional()
  @IsString()
  subsidiaryId?: string;

  @IsOptional()
  @IsString()
  templateId?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RaciStepInputDto)
  steps?: RaciStepInputDto[];
}

export class UpdateRaciProjectDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(255)
  title?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  @IsOptional()
  @IsEnum(RaciProjectStatus)
  status?: RaciProjectStatus;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  dueDate?: string;
}

export class CreateRaciMatrixDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title: string;

  @IsIn(['PROJECT', 'ORDER', 'MEETING'])
  targetType: 'PROJECT' | 'ORDER' | 'MEETING';

  @IsString()
  @IsNotEmpty()
  targetId: string;

  @IsOptional()
  @IsString()
  templateId?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RaciStepInputDto)
  steps?: RaciStepInputDto[];
}

export class ReplaceMatrixStepsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => RaciStepInputDto)
  steps: RaciStepInputDto[];
}

export class SubmitRaciDeliverableDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  deliverableNotes?: string;
}

export class RespondRaciConsultationDto {
  @IsEnum(RaciAdviceChoice)
  advice: RaciAdviceChoice;

  @IsOptional()
  @Transform(trim)
  @IsString()
  comment?: string;
}

export class DecideRaciStepDto {
  @IsBoolean()
  approved: boolean;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  reworkReason?: string;
}

export class DelegateRaciAssignmentDto {
  @IsString()
  @IsNotEmpty()
  delegatedToUserId: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Le motif de délégation est obligatoire.' })
  @MaxLength(300)
  delegationReason: string;

  @IsDateString()
  delegatedFrom: string;

  @IsDateString()
  delegatedUntil: string;
}

export class BulkReassignRaciUserDto {
  @IsString()
  @IsNotEmpty()
  fromUserId: string;

  @IsString()
  @IsNotEmpty()
  toUserId: string;

  @IsOptional()
  @IsString()
  subsidiaryId?: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  reason: string;
}
