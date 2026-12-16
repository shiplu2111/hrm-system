import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AttendanceDeviceStatus, AttendanceDeviceType } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class ListAttendanceDevicesQueryDto {
  @ApiPropertyOptional({ enum: AttendanceDeviceType })
  @IsOptional()
  @IsEnum(AttendanceDeviceType)
  deviceType?: AttendanceDeviceType;

  @ApiPropertyOptional({ enum: AttendanceDeviceStatus })
  @IsOptional()
  @IsEnum(AttendanceDeviceStatus)
  status?: AttendanceDeviceStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;
}

export class CreateAttendanceDeviceDto {
  @ApiProperty({ example: 'Lobby ZKTeco K40' })
  @IsString()
  @MaxLength(160)
  deviceName!: string;

  @ApiProperty({ enum: AttendanceDeviceType, example: AttendanceDeviceType.terminal })
  @IsEnum(AttendanceDeviceType)
  deviceType!: AttendanceDeviceType;

  @ApiPropertyOptional({ description: 'Optional bound employee UUID' })
  @IsOptional()
  @IsUUID()
  employeeId?: string | null;

  @ApiPropertyOptional({ description: 'Optional bound branch/location UUID' })
  @IsOptional()
  @IsUUID()
  locationId?: string | null;

  @ApiPropertyOptional({ example: 'HQ Main Entrance' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  locationLabel?: string | null;

  @ApiPropertyOptional({ example: 'ZKT-2026-0091' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  deviceIdentifier?: string | null;

  @ApiPropertyOptional({ description: 'Optional device API/pairing token (stored encrypted)' })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  deviceToken?: string | null;

  @ApiPropertyOptional({ enum: AttendanceDeviceStatus, default: AttendanceDeviceStatus.active })
  @IsOptional()
  @IsEnum(AttendanceDeviceStatus)
  status?: AttendanceDeviceStatus;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  suspicious?: boolean;
}

export class UpdateAttendanceDeviceDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  deviceName?: string;

  @ApiPropertyOptional({ enum: AttendanceDeviceType })
  @IsOptional()
  @IsEnum(AttendanceDeviceType)
  deviceType?: AttendanceDeviceType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  employeeId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  locationId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  locationLabel?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  deviceIdentifier?: string | null;

  @ApiPropertyOptional({ description: 'Set to replace encrypted pairing token, or null to clear' })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  deviceToken?: string | null;

  @ApiPropertyOptional({ enum: AttendanceDeviceStatus })
  @IsOptional()
  @IsEnum(AttendanceDeviceStatus)
  status?: AttendanceDeviceStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  suspicious?: boolean;
}
