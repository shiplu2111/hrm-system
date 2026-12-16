import { ApiProperty } from '@nestjs/swagger';
import type { AttendanceCaptureChannelKey } from '@hrm/shared-types';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

const CHANNEL_KEYS: AttendanceCaptureChannelKey[] = [
  'mobile',
  'web',
  'biometric',
  'qr',
  'face',
  'bot',
];

export class AttendanceCaptureChannelDto {
  @ApiProperty({ enum: CHANNEL_KEYS })
  @IsIn(CHANNEL_KEYS)
  key!: AttendanceCaptureChannelKey;

  @ApiProperty({ example: 'Mobile App GPS & Selfie' })
  @IsString()
  @MaxLength(120)
  name!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(400)
  description!: string;

  @ApiProperty()
  @IsBoolean()
  enabled!: boolean;

  @ApiProperty()
  @IsBoolean()
  requiresPhoto!: boolean;

  @ApiProperty()
  @IsBoolean()
  requiresGeofence!: boolean;

  @ApiProperty({ example: 'All Employees' })
  @IsString()
  @MaxLength(120)
  allowedRoles!: string;
}

export class UpdateAttendanceCapturePolicyDto {
  @ApiProperty({ type: [AttendanceCaptureChannelDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => AttendanceCaptureChannelDto)
  channels!: AttendanceCaptureChannelDto[];

  @ApiProperty()
  @IsBoolean()
  singleDevicePolicy!: boolean;

  @ApiProperty()
  @IsBoolean()
  blockMockLocation!: boolean;

  @ApiProperty()
  @IsBoolean()
  requireSelfieGlobal!: boolean;

  @ApiProperty()
  @IsBoolean()
  offlineSyncAllowed!: boolean;

  @ApiProperty({ example: 92, minimum: 50, maximum: 100 })
  @IsInt()
  @Min(50)
  @Max(100)
  biometricThresholdPct!: number;

  @ApiProperty({ example: 15, minimum: 5, maximum: 300 })
  @IsInt()
  @Min(5)
  @Max(300)
  qrExpirySeconds!: number;

  @ApiProperty({ example: 25, minimum: 0, maximum: 5000 })
  @IsInt()
  @Min(0)
  @Max(5000)
  gpsToleranceMeters!: number;
}
