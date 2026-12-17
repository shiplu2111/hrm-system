import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type {
  ReportExportFormat,
  ScheduledReportFrequency,
  ScheduledReportStatus,
} from '@hrm/shared-types';
import {
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

const FREQUENCIES: ScheduledReportFrequency[] = [
  'daily',
  'weekly',
  'monthly',
  'quarterly',
];
const FORMATS: ReportExportFormat[] = ['csv', 'xlsx'];
const STATUSES: ScheduledReportStatus[] = ['active', 'paused'];

export class CreateScheduledReportDto {
  @ApiProperty({ example: 'payroll.salary_register' })
  @IsString()
  @MaxLength(80)
  reportId!: string;

  @ApiProperty({ enum: FREQUENCIES, example: 'monthly' })
  @IsIn(FREQUENCIES)
  frequency!: ScheduledReportFrequency;

  @ApiProperty({ enum: FORMATS, example: 'csv' })
  @IsIn(FORMATS)
  format!: ReportExportFormat;

  @ApiProperty({ example: ['finance@company.com'] })
  @IsArray()
  @ArrayMinSize(1)
  @IsEmail({}, { each: true })
  recipients!: string[];
}

export class UpdateScheduledReportDto {
  @ApiPropertyOptional({ enum: FREQUENCIES })
  @IsOptional()
  @IsIn(FREQUENCIES)
  frequency?: ScheduledReportFrequency;

  @ApiPropertyOptional({ enum: FORMATS })
  @IsOptional()
  @IsIn(FORMATS)
  format?: ReportExportFormat;

  @ApiPropertyOptional({ example: ['finance@company.com'] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @IsEmail({}, { each: true })
  recipients?: string[];

  @ApiPropertyOptional({ enum: STATUSES })
  @IsOptional()
  @IsIn(STATUSES)
  status?: ScheduledReportStatus;
}
