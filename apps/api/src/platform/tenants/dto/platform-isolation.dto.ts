import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayUnique,
  IsArray,
  IsInt,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class UpdatePlatformProvisioningDefaultsDto {
  @ApiProperty({ example: 'BD' })
  @IsString()
  @MaxLength(16)
  defaultCountryCode!: string;

  @ApiProperty({ example: 'Auto-select from country' })
  @IsString()
  @MaxLength(80)
  defaultDataRegion!: string;

  @ApiProperty({ example: 21, minimum: 7, maximum: 60 })
  @IsInt()
  @Min(7)
  @Max(60)
  defaultTrialDays!: number;

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  enabledModules!: string[];
}
