import {
  IsOptional,
  IsString,
  MinLength,
  IsUUID,
  IsArray,
  IsIn,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreatePaymentBatchDto {
  @IsUUID()
  payrollPeriodId!: string;

  @IsOptional()
  @IsArray()
  @IsUUID(undefined, { each: true })
  payrollRunIds?: string[];
}

export class MarkPaymentBatchPaidDto {
  @IsOptional()
  transactionReference?: string;
}

export class MarkPaymentBatchFailedDto {
  @IsString()
  @MinLength(1)
  failureReason!: string;
}

export class ReconcilePaymentBatchItemDto {
  @IsUUID()
  itemId!: string;

  @IsIn(['paid', 'failed'])
  status!: 'paid' | 'failed';

  @IsOptional()
  @IsString()
  transactionReference?: string;

  @IsOptional()
  @IsString()
  failureReason?: string;
}

export class ReconcilePaymentBatchDto {
  @IsOptional()
  @IsIn(['paid', 'failed'])
  batchStatus?: 'paid' | 'failed';

  @IsOptional()
  @IsString()
  transactionReference?: string;

  @IsOptional()
  @IsString()
  failureReason?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReconcilePaymentBatchItemDto)
  items?: ReconcilePaymentBatchItemDto[];
}
