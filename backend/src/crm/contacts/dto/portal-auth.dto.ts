import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class UpdateContactProfileDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  contactName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  company?: string;

  @IsOptional()
  @IsEmail({}, { message: "L'adresse email doit être valide." })
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  niu?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  rccm?: string;
}

export class ChangeContactPasswordDto {
  @IsString()
  @IsNotEmpty({ message: 'Le mot de passe actuel est requis.' })
  currentPassword: string;

  @IsString()
  @MinLength(8, {
    message: 'Le nouveau mot de passe doit contenir au moins 8 caractères.',
  })
  newPassword: string;
}

export class ForgotContactPasswordDto {
  @IsEmail({}, { message: "L'adresse email doit être valide." })
  @IsNotEmpty()
  email: string;
}

export class VerifyContactOtpDto {
  @IsEmail({}, { message: "L'adresse email doit être valide." })
  @IsNotEmpty()
  email: string;

  @IsString()
  @Matches(/^\d{6}$/, {
    message: 'Le code OTP doit contenir exactement 6 chiffres.',
  })
  code: string;
}

export class ResetContactPasswordDto {
  @IsOptional()
  @IsEmail({}, { message: "L'adresse email doit être valide." })
  email?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{6}$/, {
    message: 'Le code OTP doit contenir exactement 6 chiffres.',
  })
  code?: string;

  @IsOptional()
  @IsString()
  token?: string;

  @IsString()
  @MinLength(8, {
    message: 'Le nouveau mot de passe doit contenir au moins 8 caractères.',
  })
  newPassword: string;
}

export class RejectContactProformaDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
