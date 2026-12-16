import {
  IsDateString,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import type {
  PayrollFormulaRuleCategory,
  PayrollFormulaRuleStatus,
} from '@hrm/shared-types';

const CATEGORIES: readonly PayrollFormulaRuleCategory[] = [
  'Overtime',
  'Allowance',
  'Bonus',
  'Deduction',
  'Tax Exemption',
];

const STATUSES: readonly PayrollFormulaRuleStatus[] = ['active', 'inactive'];

export class CreatePayrollFormulaRuleDto {
  @IsString()
  @MaxLength(160)
  name!: string;

  @IsIn(CATEGORIES)
  category!: PayrollFormulaRuleCategory;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  conditionText?: string;

  @IsString()
  @MaxLength(500)
  actionText!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  elseText?: string | null;

  @IsDateString()
  effectiveFrom!: string;

  @IsOptional()
  @IsDateString()
  effectiveTo?: string | null;

  @IsOptional()
  @IsIn(STATUSES)
  status?: PayrollFormulaRuleStatus;
}

export class UpdatePayrollFormulaRuleDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  name?: string;

  @IsOptional()
  @IsIn(CATEGORIES)
  category?: PayrollFormulaRuleCategory;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  conditionText?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  actionText?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  elseText?: string | null;

  @IsOptional()
  @IsDateString()
  effectiveFrom?: string;

  @IsOptional()
  @IsDateString()
  effectiveTo?: string | null;

  @IsOptional()
  @IsIn(STATUSES)
  status?: PayrollFormulaRuleStatus;
}

export class PayrollFormulaSandboxInputsDto {
  @IsOptional() @IsNumber() workedHours?: number;
  @IsOptional() @IsNumber() daysWorked?: number;
  @IsOptional() @IsNumber() hourlyRate?: number;
  @IsOptional() @IsNumber() standardHours?: number;
  @IsOptional() @IsNumber() otMultiplier?: number;
  @IsOptional() @IsString() attendanceStatus?: string;
  @IsOptional() @IsNumber() unpaidDays?: number;
  @IsOptional() @IsNumber() basicSalary?: number;
  @IsOptional() @IsNumber() grossEarnings?: number;
  @IsOptional() @IsNumber() workingDaysInPeriod?: number;
  @IsOptional() @IsNumber() installmentAmount?: number;
  @IsOptional() @IsNumber() remainingBalance?: number;
  @IsOptional() @IsNumber() activeCount?: number;
}

export class EvaluatePayrollFormulaDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  conditionText?: string;

  @IsString()
  @MaxLength(500)
  actionText!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  elseText?: string | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => PayrollFormulaSandboxInputsDto)
  inputs?: PayrollFormulaSandboxInputsDto;
}
