import { PaymentBatchItemStatus, PaymentBatchStatus } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { PaymentBatchesService } from './payment-batches.service';

const TENANT_ID = '10000000-0000-4000-8000-000000000001';
const COMPANY_ID = '20000000-0000-4000-8000-000000000002';
const BATCH_ID = '30000000-0000-4000-8000-000000000003';
const USER = { id: '40000000-0000-4000-8000-000000000004', tenantId: TENANT_ID } as never;

describe('PaymentBatchesService', () => {
  it('lists batches with period metadata, company currency, masked bank accounts, and exports SHA-256 CSV', async () => {
    const now = new Date('2026-12-01T00:00:00Z');
    const batchRow = {
      id: BATCH_ID,
      companyId: COMPANY_ID,
      payrollPeriodId: '50000000-0000-4000-8000-000000000005',
      referenceNumber: 'PB-202612-ABC123',
      status: PaymentBatchStatus.pending,
      totalAmount: new Decimal('5500.00'),
      itemCount: 1,
      transactionReference: null,
      failureReason: null,
      submittedAt: now,
      paidAt: null,
      failedAt: null,
      createdAt: now,
      updatedAt: now,
      company: { payrollBaseCurrency: 'BDT', country: { currency: 'BDT' } },
      payrollPeriod: {
        name: 'December 2026',
        startDate: new Date('2026-12-01'),
        endDate: new Date('2026-12-31'),
      },
      items: [
        {
          id: 'item-1',
          paymentBatchId: BATCH_ID,
          payrollRunId: 'run-1',
          employeeId: 'emp-1',
          amount: new Decimal('5500.00'),
          status: PaymentBatchItemStatus.pending,
          transactionReference: null,
          failureReason: null,
          createdAt: now,
          updatedAt: now,
          employee: {
            firstName: 'Rahim',
            lastName: 'Uddin',
            employeeNumber: 'EMP-009',
            taxProfiles: [{ bankAccountNumber: 'enc:secret-bank' }],
          },
        },
      ],
    };

    const prisma = {
      unscoped: {
        paymentBatch: {
          findMany: jest.fn().mockResolvedValue([batchRow]),
          findFirst: jest.fn().mockResolvedValue(batchRow),
        },
      },
    };
    const companyScope = {
      assertCompanyInTenant: jest.fn().mockResolvedValue({ id: COMPANY_ID, tenantId: TENANT_ID }),
    };
    const auditService = { log: jest.fn().mockResolvedValue(undefined) };
    const sensitiveFields = { mask: jest.fn().mockReturnValue('****9876') };

    const service = new PaymentBatchesService(
      prisma as never,
      companyScope as never,
      auditService as never,
      sensitiveFields as never,
    );

    const list = await service.list(COMPANY_ID);
    expect(list).toHaveLength(1);
    expect(list[0].currency).toBe('BDT');
    expect(list[0].periodName).toBe('December 2026');
    expect(list[0].items?.[0].maskedBankAccount).toBe('****9876');
    expect(list[0].items?.[0].employeeNumber).toBe('EMP-009');

    const exported = await service.exportCsv(COMPANY_ID, BATCH_ID, USER);
    expect(exported.filename).toBe('pb-202612-abc123.csv');
    expect(exported.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(exported.csv).toContain('****9876');
    expect(exported.csv).toContain('EMP-009');
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: TENANT_ID, module: 'payroll', recordId: BATCH_ID }),
    );
  });
});
