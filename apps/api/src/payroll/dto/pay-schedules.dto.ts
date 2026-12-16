import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PayScheduleFrequency, PayScheduleStatus } from '@prisma/client';

export class CreatePayScheduleDto {
  @ApiProperty({ example: 'Monthly Salaried Payroll' })
  @IsString()
  @MaxLength(160)
  name!: string;

  @ApiProperty({ enum: PayScheduleFrequency, example: PayScheduleFrequency.monthly })
  @IsEnum(PayScheduleFrequency)
  frequency!: PayScheduleFrequency;

  @ApiProperty({ example: '25th of month' })
  @IsString()
  @MaxLength(60)
  cutOffRule!: string;

  @ApiPropertyOptional({ example: 25 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  cutOffDay?: number | null;

  @ApiProperty({ example: 'Last working day' })
  @IsString()
  @MaxLength(60)
  paymentDayRule!: string;

  @ApiPropertyOptional({ example: 28 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  paymentDay?: number | null;

  @ApiPropertyOptional({ example: 'BDT' })
  @IsOptional()
  @IsString()
  @Length(3, 3)
  currency?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  autoProcess?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @ApiPropertyOptional({ enum: PayScheduleStatus, default: PayScheduleStatus.active })
  @IsOptional()
  @IsEnum(PayScheduleStatus)
  status?: PayScheduleStatus;

  @ApiPropertyOptional({ description: 'Enroll all active company employees into this schedule' })
  @IsOptional()
  @IsBoolean()
  assignAllActiveEmployees?: boolean;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  employeeIds?: string[];
}

export class UpdatePayScheduleDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  name?: string;

  @IsOptional()
  @IsEnum(PayScheduleFrequency)
  frequency?: PayScheduleFrequency;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  cutOffRule?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  cutOffDay?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  paymentDayRule?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  paymentDay?: number | null;

  @IsOptional()
  @IsString()
  @Length(3, 3)
  currency?: string;

  @IsOptional()
  @IsBoolean()
  autoProcess?: boolean;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @IsOptional()
  @IsEnum(PayScheduleStatus)
  status?: PayScheduleStatus;

  @IsOptional()
  @IsBoolean()
  assignAllActiveEmployees?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  employeeIds?: string[];
}

export class ListPaySchedulesQueryDto {
  @IsOptional()
  @IsEnum(PayScheduleStatus)
  status?: PayScheduleStatus;
}
