import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { RequirePermission } from '../rbac/require-permission.decorator';
import { RequireFeature } from '../billing/require-enterprise-feature.decorator';
import {
  CreatePaymentBatchDto,
  MarkPaymentBatchFailedDto,
  MarkPaymentBatchPaidDto,
  ReconcilePaymentBatchDto,
} from './dto/payment-batches.dto';
import type { BankTransferRail } from './bank-rails.exporter';
import { PaymentBatchesService } from './payment-batches.service';

@ApiTags('payment-batches')
@ApiBearerAuth('access-token')
@RequireFeature('basic_payroll')
@Controller('companies/:companyId/payment-batches')
export class PaymentBatchesController {
  constructor(private readonly paymentBatchesService: PaymentBatchesService) {}

  @Get()
  @RequirePermission('payroll', 'view')
  async list(@Param('companyId', ParseUUIDPipe) companyId: string) {
    return { data: await this.paymentBatchesService.list(companyId) };
  }

  @Get(':batchId/export.csv')
  @RequirePermission('payroll', 'view')
  @ApiOperation({
    summary: 'Export payment batch disbursement CSV with SHA-256 checksum header and masked bank accounts',
  })
  async exportCsv(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ): Promise<void> {
    const file = await this.paymentBatchesService.exportCsv(companyId, batchId, user);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.setHeader('X-Batch-Checksum', file.sha256);
    res.status(200).send(file.csv);
  }

  @Get(':batchId/export-rail')
  @RequirePermission('payroll', 'view')
  @ApiOperation({
    summary: 'Export payment batch in NACHA ACH, SEPA pain.001 XML, UK BACS, or Bangladesh BEFTN format',
  })
  async exportRail(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Query('rail') rail: BankTransferRail = 'beftn',
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ): Promise<void> {
    const file = await this.paymentBatchesService.exportBankRail(
      companyId,
      batchId,
      rail,
      user,
    );
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.setHeader('X-Batch-Checksum', file.sha256);
    res.status(200).send(file.content);
  }

  @Post(':batchId/reconcile')
  @RequirePermission('payroll', 'finalize')
  @ApiOperation({
    summary: 'Reconcile pending payment batch with bank settlement outcome and per-item references',
  })
  async reconcile(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Body() dto: ReconcilePaymentBatchDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return {
      data: await this.paymentBatchesService.reconcile(
        companyId,
        batchId,
        dto,
        user,
      ),
    };
  }

  @Get(':batchId')
  @RequirePermission('payroll', 'view')
  async get(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('batchId', ParseUUIDPipe) batchId: string,
  ) {
    return { data: await this.paymentBatchesService.get(companyId, batchId) };
  }

  @Post()
  @RequirePermission('payroll', 'create')
  @ApiOperation({
    summary: 'Create draft payment batch from finalized payroll runs',
  })
  async create(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body() dto: CreatePaymentBatchDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return {
      data: await this.paymentBatchesService.create(companyId, dto, user),
    };
  }

  @Post(':batchId/submit')
  @RequirePermission('payroll', 'edit')
  @ApiOperation({ summary: 'Draft → Pending' })
  async submit(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return {
      data: await this.paymentBatchesService.submit(companyId, batchId, user),
    };
  }

  @Post(':batchId/mark-paid')
  @RequirePermission('payroll', 'finalize')
  @ApiOperation({ summary: 'Pending → Paid' })
  async markPaid(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Body() dto: MarkPaymentBatchPaidDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return {
      data: await this.paymentBatchesService.markPaid(
        companyId,
        batchId,
        user,
        dto.transactionReference,
      ),
    };
  }

  @Post(':batchId/mark-failed')
  @RequirePermission('payroll', 'edit')
  @ApiOperation({ summary: 'Pending → Failed' })
  async markFailed(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Body() dto: MarkPaymentBatchFailedDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return {
      data: await this.paymentBatchesService.markFailed(
        companyId,
        batchId,
        user,
        dto.failureReason,
      ),
    };
  }
}
