import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { NoScriptInjection } from '../../../common/validators/no-script.validator';

export class ApproveEarlyAccessDto {
  @ApiPropertyOptional({
    description: 'Pilot duration in days (defaults to 90 days)',
    example: 90,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  trialDays?: number;

  @ApiPropertyOptional({ description: 'Internal admin notes recorded on approval' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  @NoScriptInjection()
  adminNotes?: string;
}

export class RejectEarlyAccessDto {
  @ApiProperty({
    description: 'Rejection reason communicated to applicant and recorded in audit log',
    example: 'Incomplete company details or unsupported region',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  @NoScriptInjection()
  reason!: string;

  @ApiPropertyOptional({ description: 'Internal admin notes (not emailed to applicant)' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  @NoScriptInjection()
  adminNotes?: string;
}
