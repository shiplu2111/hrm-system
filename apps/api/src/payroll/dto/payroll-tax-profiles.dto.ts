import {
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class UpdateCompanyEmployeeTaxDeclarationDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  taxIdNumber?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  taxRegime?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  deductions80COrRetirement?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  housingExemption?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  medicalExemption?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  otherExemptions?: number;

  @IsOptional()
  @IsIn(['verified', 'pending'])
  verificationStatus?: 'verified' | 'pending';
}
