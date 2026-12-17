import { ApiProperty } from '@nestjs/swagger';
import type { DataImportEntity } from '@hrm/shared-types';
import { ArrayMaxSize, IsArray, IsIn, IsObject } from 'class-validator';

const IMPORT_ENTITIES: DataImportEntity[] = ['employees', 'attendance'];

export class DataImportBatchDto {
  @ApiProperty({ enum: IMPORT_ENTITIES, example: 'employees' })
  @IsIn(IMPORT_ENTITIES)
  entity!: DataImportEntity;

  @ApiProperty({ type: [Object] })
  @IsArray()
  @ArrayMaxSize(1000)
  @IsObject({ each: true })
  rows!: Array<Record<string, unknown>>;
}
