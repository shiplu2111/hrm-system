import { createHash } from 'crypto';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  PaymentBatchItemStatus,
  PaymentBatchStatus,
  PayrollRunStatus,
  type PaymentBatch,
  type PaymentBatchItem,
} from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import type {
  PaymentBatchItemRecord,
  PaymentBatchRecord,
  PaymentBatchStatus as SharedPaymentBatchStatus,
  PaymentBatchTransitionResult,
} from '@hrm/shared-types';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { SensitiveFieldService } from '../crypto/sensitive-field.service';
import { PrismaService } from '../database/prisma.service';
import { CompanyScopeService } from '../organization/company-scope.service';
import type {
  CreatePaymentBatchDto,
  ReconcilePaymentBatchDto,
} from './dto/payment-batches.dto';
import {
  generateBankRailExport,
  type BankRailExportOutput,
  type BankTransferRail,
} from './bank-rails.exporter';
import {
  assertPaymentBatchTransition,
  generatePaymentBatchReference,
} from './payment-batch.utils';
import { formatDateOnly, formatMoney } from './payroll.utils';

type BatchWithItems = PaymentBatch & {
  company?: {
    payrollBaseCurrency: string | null;
    country?: { currency: string } | null;
  } | null;
  payrollPeriod?: {
    name: string | null;
    startDate: Date;
    endDate: Date;
  } | null;
  items: (PaymentBatchItem & {
    employee: {
      firstName: string;
      lastName: string;
      employeeNumber?: string;
      taxProfiles?: Array<{ bankAccountNumber: string | null }>;
    };
  })[];
};

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

@Injectable()
export class PaymentBatchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly companyScope: CompanyScopeService,
    private readonly auditService: AuditService,
    private readonly sensitiveFields: SensitiveFieldService,
  ) {}

  async list(companyId: string): Promise<PaymentBatchRecord[]> {
    await this.companyScope.assertCompanyInTenant(companyId);
    const rows = await this.prisma.unscoped.paymentBatch.findMany({
      where: { companyId },
      include: this.itemInclude(),
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((row) => this.toRecord(row));
  }

  async get(companyId: string, batchId: string): Promise<PaymentBatchRecord> {
    const row = await this.findOrThrow(companyId, batchId);
    return this.toRecord(row);
  }

  async exportCsv(
    companyId: string,
    batchId: string,
    user: AuthenticatedUser,
  ): Promise<{ csv: string; filename: string; sha256: string }> {
    const company = await this.companyScope.assertCompanyInTenant(companyId);
    const row = await this.findOrThrow(companyId, batchId);
    const record = this.toRecord(row);
    const currency = record.currency ?? 'USD';

    const header = [
      'Batch Reference',
      'Period',
      'Employee Number',
      'Employee Name',
      'Masked Bank Account',
      'Currency',
      'Amount',
      'Item Status',
      'Transaction Reference',
      'Failure Reason',
    ];
    const lines = [header.map(escapeCsvCell).join(',')];

    for (const item of record.items ?? []) {
      lines.push(
        [
          record.referenceNumber,
          record.periodName ?? `${record.periodStartDate ?? ''} to ${record.periodEndDate ?? ''}`,
          item.employeeNumber ?? '',
          item.employeeName ?? '',
          item.maskedBankAccount || 'Not configured',
          currency,
          item.amount,
          item.status,
          item.transactionReference ?? '',
          item.failureReason ?? '',
        ]
          .map(escapeCsvCell)
          .join(','),
      );
    }

    const csv = lines.join('\n');
    const sha256 = createHash('sha256').update(csv, 'utf8').digest('hex');

    await this.auditService.log({
      tenantId: company.tenantId,
      userId: user.id,
      action: 'update',
      module: 'payroll',
      recordId: batchId,
      newValue: {
        actionDetail: 'export_payment_batch_csv',
        referenceNumber: record.referenceNumber,
        itemCount: record.itemCount,
        sha256,
      },
    });

    return {
      csv,
      filename: `${record.referenceNumber.toLowerCase()}.csv`,
      sha256,
    };
  }

  async exportBankRail(
    companyId: string,
    batchId: string,
    rail: BankTransferRail,
    user: AuthenticatedUser,
  ): Promise<BankRailExportOutput> {
    const company = await this.companyScope.assertCompanyInTenant(companyId);
    const row = await this.findOrThrow(companyId, batchId);
    const record = this.toRecord(row);
    const currency = record.currency ?? 'USD';
    const effectiveDate =
      record.periodEndDate ?? new Date().toISOString().slice(0, 10);

    const railItems = row.items.map((item) => {
      const profile = item.employee.taxProfiles?.[0];
      let accountNumber = '';
      if (profile?.bankAccountNumber) {
        try {
          accountNumber = this.sensitiveFields.reveal(profile.bankAccountNumber) ?? '';
        } catch {
          accountNumber = '';
        }
      }
      return {
        employeeNumber: item.employee.employeeNumber ?? '',
        employeeName: `${item.employee.firstName} ${item.employee.lastName}`.trim(),
        accountNumber,
        amount: formatMoney(item.amount),
        transactionReference: item.transactionReference,
      };
    });

    const output = generateBankRailExport({
      rail,
      referenceNumber: record.referenceNumber,
      companyName: company.name ?? 'MONO-HR Company',
      currency,
      effectiveDate,
      items: railItems,
    });

    await this.auditService.log({
      tenantId: company.tenantId,
      userId: user.id,
      action: 'update',
      module: 'payroll',
      recordId: batchId,
      newValue: {
        actionDetail: 'export_payment_batch_rail',
        rail: output.rail,
        referenceNumber: record.referenceNumber,
        itemCount: record.itemCount,
        sha256: output.sha256,
      },
    });

    return output;
  }

  async reconcile(
    companyId: string,
    batchId: string,
    dto: ReconcilePaymentBatchDto,
    user: AuthenticatedUser,
  ): Promise<PaymentBatchTransitionResult> {
    const company = await this.companyScope.assertCompanyInTenant(companyId);
    const existing = await this.findOrThrow(companyId, batchId);

    if (existing.status !== PaymentBatchStatus.pending) {
      throw new BadRequestException({
        code: 'INVALID_TRANSITION',
        message: 'Only pending payment batches can be reconciled.',
      });
    }

    const itemUpdates = new Map(
      (dto.items ?? []).map((entry) => [entry.itemId, entry]),
    );

    const hasAnyFailedItem =
      dto.batchStatus === 'failed' ||
      (dto.items ?? []).some((entry) => entry.status === 'failed');

    const nextBatchStatus = hasAnyFailedItem
      ? PaymentBatchStatus.failed
      : PaymentBatchStatus.paid;

    const now = new Date();
    await this.prisma.unscoped.$transaction(async (tx) => {
      for (const item of existing.items) {
        const override = itemUpdates.get(item.id);
        const itemStatus =
          override?.status ??
          (dto.batchStatus === 'failed'
            ? PaymentBatchItemStatus.failed
            : PaymentBatchItemStatus.paid);
        await tx.paymentBatchItem.update({
          where: { id: item.id },
          data: {
            status: itemStatus,
            transactionReference:
              override?.transactionReference ??
              dto.transactionReference ??
              item.transactionReference,
            failureReason:
              itemStatus === PaymentBatchItemStatus.failed
                ? (override?.failureReason ?? dto.failureReason ?? 'Bank settlement failed')
                : null,
          },
        });
      }

      await tx.paymentBatch.update({
        where: { id: existing.id },
        data: {
          status: nextBatchStatus,
          transactionReference:
            dto.transactionReference ?? existing.transactionReference,
          failureReason:
            nextBatchStatus === PaymentBatchStatus.failed
              ? (dto.failureReason ?? 'One or more bank transfers failed reconciliation')
              : null,
          paidAt: nextBatchStatus === PaymentBatchStatus.paid ? now : null,
          failedAt: nextBatchStatus === PaymentBatchStatus.failed ? now : null,
        },
      });
    });

    await this.auditService.log({
      tenantId: company.tenantId,
      userId: user.id,
      action: 'update',
      module: 'payroll',
      recordId: batchId,
      oldValue: { status: existing.status },
      newValue: {
        actionDetail: 'reconcile_payment_batch',
        status: nextBatchStatus,
        transactionReference: dto.transactionReference ?? null,
        itemOverridesCount: dto.items?.length ?? 0,
      },
    });

    const updated = await this.findOrThrow(companyId, batchId);
    return {
      batch: this.toRecord(updated),
      previousStatus: existing.status as SharedPaymentBatchStatus,
      newStatus: nextBatchStatus as SharedPaymentBatchStatus,
    };
  }

  /** Build a draft batch from finalized (unbatched) runs in a payroll period. */
  async create(
    companyId: string,
    dto: CreatePaymentBatchDto,
    user: AuthenticatedUser,
  ): Promise<PaymentBatchRecord> {
    const company = await this.companyScope.assertCompanyInTenant(companyId);

    const period = await this.prisma.unscoped.payrollPeriod.findFirst({
      where: { id: dto.payrollPeriodId, companyId },
    });
    if (!period) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Payroll period not found',
      });
    }

    const runs = await this.prisma.unscoped.payrollRun.findMany({
      where: {
        payrollPeriodId: dto.payrollPeriodId,
        deletedAt: null,
        status: { in: [PayrollRunStatus.finalized, PayrollRunStatus.paid] },
        paymentBatchItem: null,
        ...(dto.payrollRunIds?.length
          ? { id: { in: dto.payrollRunIds } }
          : {}),
      },
    });

    if (runs.length === 0) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'No eligible finalized payroll runs available for this batch',
      });
    }

    const totalAmount = runs.reduce(
      (sum, run) => sum.plus(run.netPayBase ?? run.netPay),
      new Decimal(0),
    );

    const row = await this.prisma.unscoped.paymentBatch.create({
      data: {
        companyId,
        payrollPeriodId: dto.payrollPeriodId,
        referenceNumber: generatePaymentBatchReference(period.endDate),
        status: PaymentBatchStatus.draft,
        totalAmount,
        itemCount: runs.length,
        items: {
          create: runs.map((run) => ({
            payrollRunId: run.id,
            employeeId: run.employeeId,
            amount: run.netPay,
            status: PaymentBatchItemStatus.pending,
          })),
        },
      },
      include: this.itemInclude(),
    });

    await this.auditService.log({
      tenantId: company.tenantId,
      userId: user.id,
      action: 'create',
      module: 'payroll',
      recordId: row.id,
      newValue: this.toRecord(row) as unknown as Record<string, unknown>,
    });

    return this.toRecord(row);
  }

  async submit(
    companyId: string,
    batchId: string,
    user: AuthenticatedUser,
  ): Promise<PaymentBatchTransitionResult> {
    return this.transition(companyId, batchId, 'pending', user, {
      submittedAt: new Date(),
    });
  }

  async markPaid(
    companyId: string,
    batchId: string,
    user: AuthenticatedUser,
    transactionReference?: string,
  ): Promise<PaymentBatchTransitionResult> {
    if (user.isSupportAccess) {
      throw new ForbiddenException({
        code: 'SUPPORT_ACCESS_RESTRICTED',
        message:
          'Security Policy: Support engineers are strictly prohibited from executing payments.',
      });
    }

    return this.transition(companyId, batchId, 'paid', user, {
      paidAt: new Date(),
      transactionReference: transactionReference?.trim() || null,
      itemStatus: PaymentBatchItemStatus.paid,
      itemTransactionReference: transactionReference?.trim() || null,
    });
  }

  async markFailed(
    companyId: string,
    batchId: string,
    user: AuthenticatedUser,
    failureReason: string,
  ): Promise<PaymentBatchTransitionResult> {
    return this.transition(companyId, batchId, 'failed', user, {
      failedAt: new Date(),
      failureReason: failureReason.trim(),
      itemStatus: PaymentBatchItemStatus.failed,
      itemFailureReason: failureReason.trim(),
    });
  }

  private async transition(
    companyId: string,
    batchId: string,
    targetStatus: SharedPaymentBatchStatus,
    user: AuthenticatedUser,
    extras: {
      submittedAt?: Date;
      paidAt?: Date;
      failedAt?: Date;
      transactionReference?: string | null;
      failureReason?: string;
      itemStatus?: PaymentBatchItemStatus;
      itemTransactionReference?: string | null;
      itemFailureReason?: string;
    },
  ): Promise<PaymentBatchTransitionResult> {
    const company = await this.companyScope.assertCompanyInTenant(companyId);
    const existing = await this.findOrThrow(companyId, batchId);
    const previousStatus = existing.status as SharedPaymentBatchStatus;

    if (previousStatus === targetStatus) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Payment batch is already in the requested status',
      });
    }

    assertPaymentBatchTransition(previousStatus, targetStatus);

    const row = await this.prisma.unscoped.$transaction(async (tx) => {
      await tx.paymentBatch.update({
        where: { id: batchId },
        data: {
          status: targetStatus as PaymentBatchStatus,
          ...(extras.submittedAt ? { submittedAt: extras.submittedAt } : {}),
          ...(extras.paidAt ? { paidAt: extras.paidAt } : {}),
          ...(extras.failedAt ? { failedAt: extras.failedAt } : {}),
          ...(extras.transactionReference !== undefined
            ? { transactionReference: extras.transactionReference }
            : {}),
          ...(extras.failureReason !== undefined
            ? { failureReason: extras.failureReason }
            : {}),
        },
        include: this.itemInclude(),
      });

      if (extras.itemStatus) {
        await tx.paymentBatchItem.updateMany({
          where: { paymentBatchId: batchId },
          data: {
            status: extras.itemStatus,
            ...(extras.itemTransactionReference !== undefined
              ? { transactionReference: extras.itemTransactionReference }
              : {}),
            ...(extras.itemFailureReason !== undefined
              ? { failureReason: extras.itemFailureReason }
              : {}),
          },
        });
      }

      return tx.paymentBatch.findUniqueOrThrow({
        where: { id: batchId },
        include: this.itemInclude(),
      });
    });

    await this.auditService.log({
      tenantId: company.tenantId,
      userId: user.id,
      action: targetStatus === 'paid' ? 'finalize' : 'update',
      module: 'payroll',
      recordId: batchId,
      oldValue: {
        ...this.toRecord(existing),
        transition: { from: previousStatus, to: targetStatus },
      } as unknown as Record<string, unknown>,
      newValue: this.toRecord(row) as unknown as Record<string, unknown>,
    });

    return {
      batch: this.toRecord(row),
      previousStatus,
      newStatus: targetStatus,
    };
  }

  private itemInclude() {
    return {
      company: {
        select: {
          payrollBaseCurrency: true,
          country: { select: { currency: true } },
        },
      },
      payrollPeriod: {
        select: {
          name: true,
          startDate: true,
          endDate: true,
        },
      },
      items: {
        include: {
          employee: {
            select: {
              firstName: true,
              lastName: true,
              employeeNumber: true,
              taxProfiles: {
                orderBy: { updatedAt: 'desc' as const },
                take: 1,
                select: { bankAccountNumber: true },
              },
            },
          },
        },
        orderBy: { createdAt: 'asc' as const },
      },
    };
  }

  private async findOrThrow(
    companyId: string,
    batchId: string,
  ): Promise<BatchWithItems> {
    await this.companyScope.assertCompanyInTenant(companyId);
    const row = await this.prisma.unscoped.paymentBatch.findFirst({
      where: { id: batchId, companyId },
      include: this.itemInclude(),
    });
    if (!row) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Payment batch not found',
      });
    }
    return row;
  }

  private toRecord(row: BatchWithItems): PaymentBatchRecord {
    const currency =
      row.company?.payrollBaseCurrency ?? row.company?.country?.currency ?? 'USD';
    return {
      id: row.id,
      companyId: row.companyId,
      payrollPeriodId: row.payrollPeriodId,
      ...(row.payrollPeriod
        ? {
            periodName: row.payrollPeriod.name ?? null,
            periodStartDate: formatDateOnly(row.payrollPeriod.startDate),
            periodEndDate: formatDateOnly(row.payrollPeriod.endDate),
          }
        : {}),
      currency,
      referenceNumber: row.referenceNumber,
      status: row.status as SharedPaymentBatchStatus,
      totalAmount: formatMoney(row.totalAmount),
      itemCount: row.itemCount,
      transactionReference: row.transactionReference,
      failureReason: row.failureReason,
      submittedAt: row.submittedAt?.toISOString() ?? null,
      paidAt: row.paidAt?.toISOString() ?? null,
      failedAt: row.failedAt?.toISOString() ?? null,
      items: row.items.map((item) => this.toItemRecord(item)),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toItemRecord(
    item: BatchWithItems['items'][number],
  ): PaymentBatchItemRecord {
    const encryptedBank = item.employee.taxProfiles?.[0]?.bankAccountNumber ?? null;
    const maskedBankAccount = encryptedBank
      ? this.sensitiveFields.mask(encryptedBank)
      : null;

    return {
      id: item.id,
      payrollRunId: item.payrollRunId,
      employeeId: item.employeeId,
      ...(item.employee.employeeNumber
        ? { employeeNumber: item.employee.employeeNumber }
        : {}),
      employeeName: `${item.employee.firstName} ${item.employee.lastName}`.trim(),
      maskedBankAccount,
      amount: formatMoney(item.amount),
      status: item.status,
      transactionReference: item.transactionReference,
      failureReason: item.failureReason,
    };
  }
}
