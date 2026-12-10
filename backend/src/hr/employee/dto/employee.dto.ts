import {
  IsString,
  IsDate,
  IsEmail,
  IsEnum,
  IsDecimal,
  IsNotEmpty,
  IsOptional,
  IsArray,
  Matches,
  Min,
  Max,
  Length,
  IsUUID,
  IsNumber,
  IsInt,
  ValidateNested,
  ValidateIf,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { PartialType } from '@nestjs/mapped-types';
import {
  Gender,
  ContractType,
  EmployeeStatus,
  PaymentMethod,
  LeaveType,
  SalaryInputMode,
} from '@prisma/client'; // Assumons que ces enums sont générés par Prisma

const emptyToUndefined = ({ value }: { value: unknown }) =>
  value === '' ? undefined : value;

export class LeaveBalanceDto {
  @IsNumber()
  @Min(0)
  annual: number;

  @IsNumber()
  @Min(0)
  sick: number;

  @IsNumber()
  @Min(0)
  personal: number;

  @IsNumber()
  @Min(0)
  maternity: number;

  @IsNumber()
  @Min(0)
  paternity: number;

  @IsNumber()
  @Min(0)
  other: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  unpaid?: number;
}

export class LeaveRecordDto {
  @IsNotEmpty()
  @IsEnum(LeaveType)
  leaveRecordType: LeaveType;

  @IsNotEmpty()
  @IsDate()
  @Transform(({ value }) => new Date(value))
  startDate: Date;

  @IsNotEmpty()
  @IsDate()
  @Transform(({ value }) => new Date(value))
  endDate: Date;

  @IsNotEmpty()
  @IsInt()
  @Min(1)
  days: number;
}

export class IndemnitiesDto {
  @IsNotEmpty()
  @IsString()
  type: string; // housing, transport, meals, family, representation, etc.

  @IsNotEmpty()
  @IsNumber()
  @Min(0)
  amount: number; // Montant en FCFA
}

export class SingleDocumentDto {
  @IsNotEmpty()
  @IsString()
  name: string;

  @IsNotEmpty()
  @IsString()
  url: string;
}

export class EmployeeDocumentsDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => SingleDocumentDto)
  contract?: SingleDocumentDto | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => SingleDocumentDto)
  idCard?: SingleDocumentDto | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => SingleDocumentDto)
  workPermit?: SingleDocumentDto | null;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SingleDocumentDto)
  diplomas?: SingleDocumentDto[];
}

export class CreateEmployeeDto {
  @IsNotEmpty()
  @IsString()
  @Length(1, 100)
  lastName: string;

  @IsNotEmpty()
  @IsString()
  @Length(1, 100)
  firstName: string;

  @IsNotEmpty()
  @IsDate()
  @Transform(({ value }) => new Date(value))
  birthDate: Date;

  @IsNotEmpty()
  @IsString()
  address: string;

  @IsNotEmpty()
  @IsString()
  @Matches(/^[+]?[0-9\s\-()]{7,20}$/, {
    message: 'Invalid phone number format',
  })
  phone: string;

  @IsNotEmpty()
  @IsEmail()
  @Length(1, 150)
  email: string;

  @IsNotEmpty()
  @IsString()
  @Length(1, 50)
  nationality: string;

  @IsNotEmpty()
  @IsString()
  @Length(1, 50)
  socialSecurityNumber: string;

  @IsNotEmpty()
  @IsString()
  @Length(1, 100)
  positions: string;

  @IsNotEmpty()
  @IsString()
  @Length(1, 100)
  department: string;

  @IsNotEmpty()
  @IsDate()
  @Transform(({ value }) => new Date(value))
  hireDate: Date;

  @IsNotEmpty()
  @IsString()
  @Length(1, 100)
  workLocation: string;

  @IsOptional()
  @IsEnum(SalaryInputMode)
  salaryInputMode?: SalaryInputMode;

  @ValidateIf((o) => o.salaryInputMode === SalaryInputMode.NET)
  @IsNumber()
  @Min(0)
  targetNetSalary?: number;

  @IsNotEmpty()
  @IsNumber()
  @Min(0)
  baseSalary: number;

  @IsNotEmpty()
  @IsNumber()
  @Min(0)
  bonus: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  benefits?: string[];

  @IsNotEmpty()
  @IsEnum(Gender)
  gender: Gender;

  @IsNotEmpty()
  @IsEnum(ContractType)
  contractType: ContractType;

  @IsNotEmpty()
  @IsEnum(EmployeeStatus)
  status: EmployeeStatus;

  @IsNotEmpty()
  @IsEnum(PaymentMethod)
  paymentMethod: PaymentMethod;

  // Banking Information (only required if paymentMethod is BANK_TRANSFER)
  @ValidateIf((o) => o.paymentMethod === PaymentMethod.BANK_TRANSFER)
  @IsString()
  @Length(1, 100)
  bankName?: string;

  @ValidateIf((o) => o.paymentMethod === PaymentMethod.BANK_TRANSFER)
  @IsString()
  bankAccountNumber?: string;

  @IsOptional()
  @IsString()
  managerId?: string;

  @IsOptional()
  @IsString()
  subsidiaryId?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => LeaveBalanceDto)
  leaveBalance?: LeaveBalanceDto;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => LeaveRecordDto)
  leaveRecords?: LeaveRecordDto[];

  @IsOptional()
  @ValidateNested()
  @Type(() => EmployeeDocumentsDto)
  documents?: EmployeeDocumentsDto;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => IndemnitiesDto)
  indemnities?: IndemnitiesDto[]; // Array of indemnities

  // Personal information fields
  @IsOptional()
  @IsNumber()
  @Min(0)
  numberDependents?: number;

  @IsOptional()
  @IsEnum(['SINGLE', 'MARRIED', 'DIVORCED', 'WIDOWED'], {
    message: 'Situation must be SINGLE, MARRIED, DIVORCED, or WIDOWED',
  })
  situationMatrimony?: string;

  // Cameroon-specific fields — le formulaire envoie "" tant qu'un identifiant facultatif est inconnu.
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @Length(1, 20)
  cnpsNumber?: string;

  @IsOptional()
  @IsString()
  cnpsNumberEncrypted?: string;

  @IsOptional()
  @IsString()
  @Length(1, 1)
  categoryCodeCNPS?: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @Length(1, 15)
  taxIdNTif?: string;
}

export class UpdateEmployeeDto extends PartialType(CreateEmployeeDto) {} // Pour les mises à jour partielles
