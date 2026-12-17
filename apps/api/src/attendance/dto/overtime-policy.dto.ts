import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { OvertimeCapBreachAction } from '@hrm/shared-types';
import {
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export class UpdateOvertimePolicyDto {
  @ApiProperty({ example: 1.5, minimum: 1, maximum: 10 })
  @IsNumber()
  @Min(1)
  @Max(10)
  weekdayMultiplier!: number;

  @ApiProperty({ example: 2.0, minimum: 1, maximum: 10 })
  @IsNumber()
  @Min(1)
  @Max(10)
  weekendMultiplier!: number;

  @ApiProperty({ example: 2.5, minimum: 1, maximum: 10 })
  @IsNumber()
  @Min(1)
  @Max(10)
  holidayMultiplier!: number;

  @ApiProperty({ example: 1.5, minimum: 1, maximum: 10 })
  @IsNumber()
  @Min(1)
  @Max(10)
  nightMultiplier!: number;

  @ApiPropertyOptional({ example: '22:00' })
  @IsOptional()
  @IsString()
  @Matches(TIME_PATTERN, {
    message: 'nightShiftWindowStart must be in HH:mm 24-hour format',
  })
  nightShiftWindowStart?: string;

  @ApiPropertyOptional({ example: '06:00' })
  @IsOptional()
  @IsString()
  @Matches(TIME_PATTERN, {
    message: 'nightShiftWindowEnd must be in HH:mm 24-hour format',
  })
  nightShiftWindowEnd?: string;

  @ApiPropertyOptional({ example: 3, nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(24)
  maxDailyOvertimeHours?: number | null;

  @ApiPropertyOptional({ example: 20, nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(168)
  maxWeeklyOvertimeHours?: number | null;

  @ApiPropertyOptional({ example: 60, nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(744)
  maxMonthlyOvertimeHours?: number | null;

  @ApiPropertyOptional({ enum: ['flag', 'auto_cap'] })
  @IsOptional()
  @IsIn(['flag', 'auto_cap'])
  actionOnCapBreach?: OvertimeCapBreachAction;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  requireManagerApproval?: boolean;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  timeOffInLieuAllowed?: boolean;

  @ApiPropertyOptional({ example: 2, nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(24)
  autoApprovalThresholdHours?: number | null;

  @ApiPropertyOptional({ example: '2026-12-17' })
  @IsOptional()
  @IsString()
  @Matches(DATE_PATTERN, {
    message: 'effectiveFrom must be in YYYY-MM-DD format',
  })
  effectiveFrom?: string;

  @ApiPropertyOptional({ example: null, nullable: true })
  @IsOptional()
  @IsString()
  @Matches(DATE_PATTERN, {
    message: 'effectiveTo must be in YYYY-MM-DD format',
  })
  effectiveTo?: string | null;
}
