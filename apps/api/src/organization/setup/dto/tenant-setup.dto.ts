import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import type { TenantSetupWorkDay } from '@hrm/shared-types';
import { NoScriptInjection } from '../../../common/validators/no-script.validator';

const WORK_DAYS: TenantSetupWorkDay[] = [
  'mon',
  'tue',
  'wed',
  'thu',
  'fri',
  'sat',
  'sun',
];

export class SetupCompanyProfileDto {
  @ApiProperty({ example: 'Acme Logistics Pty Ltd' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  @NoScriptInjection()
  tenantName!: string;

  @ApiProperty({ example: 'Acme Logistics HQ' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  @NoScriptInjection()
  companyName!: string;

  @ApiProperty({ example: 1, minimum: 1, maximum: 12 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  financialYearStart!: number;

  @ApiProperty({ example: 'Asia/Dhaka' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  timezone!: string;

  @ApiProperty({ example: 'DD/MM/YYYY' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  dateFormat!: string;

  @ApiProperty({ example: '1,234.56' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  numberFormat!: string;

  @ApiProperty({ example: 'en' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(8)
  defaultLanguage!: string;
}

export class SetupLocationsDepartmentsDto {
  @ApiProperty({ example: 'Headquarters' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  @NoScriptInjection()
  locationName!: string;

  @ApiPropertyOptional({ example: 'House 12, Road 4, Gulshan, Dhaka' })
  @IsOptional()
  @IsString()
  @MaxLength(240)
  @NoScriptInjection()
  locationAddress?: string;

  @ApiPropertyOptional({ example: 'Asia/Dhaka' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  locationTimezone?: string;

  @ApiProperty({ type: [String], example: ['Engineering', 'Human Resources', 'Operations'] })
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  @NoScriptInjection({ each: true })
  departments!: string[];
}

export class SetupWorkScheduleDto {
  @ApiProperty({ example: 'Standard Office Shift' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @NoScriptInjection()
  shiftName!: string;

  @ApiProperty({ example: '09:00' })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'startTime must be in HH:mm 24-hour format',
  })
  startTime!: string;

  @ApiProperty({ example: '18:00' })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'endTime must be in HH:mm 24-hour format',
  })
  endTime!: string;

  @ApiProperty({ example: 15, minimum: 0, maximum: 180 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(180)
  graceMinutes!: number;

  @ApiProperty({ enum: WORK_DAYS, isArray: true })
  @IsArray()
  @ArrayMinSize(1)
  @IsIn(WORK_DAYS, { each: true })
  workDays!: TenantSetupWorkDay[];
}

export class SetupBrandingDto {
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  skip?: boolean;

  @ApiPropertyOptional({ example: 'Acme HR Portal' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  @NoScriptInjection()
  appTitle?: string;

  @ApiPropertyOptional({ example: '#2563EB' })
  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/, {
    message: 'primaryColor must be a 6-digit hex code such as #2563EB',
  })
  primaryColor?: string;

  @ApiPropertyOptional({ example: 'Acme People Team' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  @NoScriptInjection()
  emailSenderName?: string;
}

export class SetupFirstEmployeeDto {
  @ApiProperty({ example: 'Nadia' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  @NoScriptInjection()
  firstName!: string;

  @ApiProperty({ example: 'Rahman' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  @NoScriptInjection()
  lastName!: string;

  @ApiPropertyOptional({ example: 'nadia@acme-logistics.com' })
  @IsOptional()
  @IsEmail()
  @MaxLength(160)
  workEmail?: string;

  @ApiPropertyOptional({ example: 'Human Resources' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @NoScriptInjection()
  departmentName?: string;

  @ApiPropertyOptional({ example: 'EMP-0001' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  employeeNumber?: string;

  @ApiPropertyOptional({ example: '2026-12-15' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'hireDate must be YYYY-MM-DD',
  })
  hireDate?: string;
}

export class CompleteTenantSetupDto {
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  skipInvite?: boolean;

  @ApiPropertyOptional({ type: SetupFirstEmployeeDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => SetupFirstEmployeeDto)
  firstEmployee?: SetupFirstEmployeeDto;
}
