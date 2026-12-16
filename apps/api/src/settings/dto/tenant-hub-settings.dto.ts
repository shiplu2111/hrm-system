import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class UpdateTenantSecurityPolicyDto {
  @ApiProperty()
  @IsBoolean()
  twoFactorEnabled!: boolean;

  @ApiProperty()
  @IsBoolean()
  ssoEnabled!: boolean;

  @ApiProperty({ minimum: 5, maximum: 240 })
  @IsInt()
  @Min(5)
  @Max(240)
  sessionTimeoutMinutes!: number;

  @ApiProperty({ minimum: 10, maximum: 10000 })
  @IsInt()
  @Min(10)
  @Max(10000)
  rateLimitPerMin!: number;

  @ApiProperty({ minimum: 8, maximum: 64 })
  @IsInt()
  @Min(8)
  @Max(64)
  passwordMinLength!: number;

  @ApiProperty()
  @IsBoolean()
  requireSpecialChar!: boolean;

  @ApiProperty()
  @IsBoolean()
  requireNumbers!: boolean;
}

export class UpdateTenantConnectorDto {
  @ApiProperty()
  @IsBoolean()
  connected!: boolean;

  @ApiPropertyOptional({ example: 'Real-time' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  syncFrequency?: string;

  @ApiPropertyOptional({ description: 'Encrypted webhook/endpoint URL; null clears it' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  webhookUrl?: string | null;
}

export class RequestTenantBackupExportDto {
  @ApiPropertyOptional({ example: 'Scheduled monthly compliance export' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}
