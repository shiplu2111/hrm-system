import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class TrackWebsiteVisitDto {
  @ApiProperty({ enum: ['pageview', 'duration'] })
  @IsIn(['pageview', 'duration'])
  type!: 'pageview' | 'duration';

  @ApiProperty({ maxLength: 64 })
  @IsString()
  @MaxLength(64)
  sessionId!: string;

  @ApiProperty({ maxLength: 500 })
  @IsString()
  @MaxLength(500)
  path!: string;

  @ApiPropertyOptional({ maxLength: 16 })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  locale?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  referrer?: string;

  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  utmSource?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 7200 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(7200)
  durationSec?: number;
}
