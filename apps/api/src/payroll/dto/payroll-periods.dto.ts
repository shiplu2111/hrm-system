import { IsDateString, IsEnum, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { PayrollPeriodStatus } from '@prisma/client';

export class CreatePayrollPeriodDto {
  @IsOptional()
  @IsUUID('4')
  payScheduleId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  name?: string;

  @IsDateString()
  startDate!: string;

  @IsDateString()
  endDate!: string;

  @IsOptional()
  @IsDateString()
  cutOffDate?: string;

  @IsDateString()
  paymentDate!: string;
}

/** Status is not editable — it follows the period's payroll runs. */
export class UpdatePayrollPeriodDto {
  @IsOptional()
  @IsUUID('4')
  payScheduleId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  name?: string | null;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;

  @IsOptional()
  @IsDateString()
  cutOffDate?: string | null;

  @IsOptional()
  @IsDateString()
  paymentDate?: string;
}

export class ListPayrollPeriodsQueryDto {
  @IsOptional()
  @IsEnum(PayrollPeriodStatus)
  status?: PayrollPeriodStatus;
}
