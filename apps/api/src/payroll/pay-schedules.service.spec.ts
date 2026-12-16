import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PayScheduleFrequency, PayScheduleStatus } from '@prisma/client';
import { PaySchedulesService } from './pay-schedules.service';

const TENANT_ID = '10000000-0000-4000-8000-000000000001';
const COMPANY_ID = '20000000-0000-4000-8000-000000000002';
const USER = { id: '30000000-0000-4000-8000-000000000003', tenantId: TENANT_ID } as never;

describe('PaySchedulesService', () => {
  const buildService = () => {
    const tx = {
      paySchedule: {
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      employee: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
    const prisma = {
      unscoped: {
        company: {
          findFirst: jest.fn().mockResolvedValue({
            id: COMPANY_ID,
            tenantId: TENANT_ID,
            payrollBaseCurrency: 'BDT',
            country: { currency: 'BDT' },
          }),
        },
        paySchedule: {
          findMany: jest.fn().mockResolvedValue([]),
          findFirst: jest.fn(),
        },
        employee: {
          groupBy: jest.fn().mockResolvedValue([]),
          count: jest.fn().mockResolvedValue(0),
        },
        payrollPeriod: {
          findMany: jest.fn().mockResolvedValue([]),
        },
        $transaction: jest.fn((cb: (client: typeof tx) => Promise<unknown>) => cb(tx)),
      },
    };
    const companyScope = {
      assertCompanyInTenant: jest.fn().mockResolvedValue({
        id: COMPANY_ID,
        tenantId: TENANT_ID,
        name: 'Sarav2 HQ',
      }),
    };
    const auditService = {
      log: jest.fn().mockResolvedValue(undefined),
    };

    const service = new PaySchedulesService(
      prisma as never,
      companyScope as never,
      auditService as never,
    );

    return { service, prisma, tx, companyScope, auditService };
  };

  it('returns honest empty state with zero covered employees and company default currency', async () => {
    const { service } = buildService();
    const res = await service.list(COMPANY_ID);
    expect(res.schedules).toEqual([]);
    expect(res.overview).toEqual({
      activeSchedulesCount: 0,
      totalSchedulesCount: 0,
      coveredEmployeesCount: 0,
      totalActiveEmployeesCount: 0,
      nextCutOffDate: null,
      nextCutOffScheduleName: null,
      nextPayDate: null,
      nextPayScheduleName: null,
      defaultCurrency: 'BDT',
    });
  });

  it('creates a pay schedule scoped to tenant & company, defaults to company currency, and writes audit log', async () => {
    const { service, tx, prisma, auditService } = buildService();
    const now = new Date();
    tx.paySchedule.create.mockResolvedValue({
      id: '40000000-0000-4000-8000-000000000004',
      tenantId: TENANT_ID,
      companyId: COMPANY_ID,
      name: 'BD Monthly Staff',
      frequency: PayScheduleFrequency.monthly,
      cutOffRule: '25th of month',
      cutOffDay: 25,
      paymentDayRule: 'Last working day',
      paymentDay: null,
      currency: 'BDT',
      autoProcess: true,
      isDefault: true,
      status: PayScheduleStatus.active,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });
    prisma.unscoped.employee.count.mockResolvedValueOnce(12);

    const created = await service.create(
      COMPANY_ID,
      {
        name: 'BD Monthly Staff',
        frequency: PayScheduleFrequency.monthly,
        cutOffRule: '25th of month',
        cutOffDay: 25,
        paymentDayRule: 'Last working day',
        isDefault: true,
        assignAllActiveEmployees: true,
      },
      USER,
    );

    expect(created.currency).toBe('BDT');
    expect(created.employeesCount).toBe(12);
    expect(tx.employee.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ tenantId: TENANT_ID, companyId: COMPANY_ID }),
      }),
    );
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: TENANT_ID, action: 'create', module: 'payroll' }),
      tx,
    );
  });

  it('rejects cross-company employee IDs during assignment', async () => {
    const { service, prisma } = buildService();
    prisma.unscoped.employee.count.mockResolvedValueOnce(0);

    await expect(
      service.create(
        COMPANY_ID,
        {
          name: 'Invalid Staff Group',
          frequency: PayScheduleFrequency.monthly,
          cutOffRule: '25th of month',
          paymentDayRule: 'Last working day',
          employeeIds: ['50000000-0000-4000-8000-000000000005'],
        },
        USER,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('soft-deletes schedule, clears employee assignments, and logs audit', async () => {
    const { service, prisma, tx, auditService } = buildService();
    const now = new Date();
    prisma.unscoped.paySchedule.findFirst.mockResolvedValue({
      id: '40000000-0000-4000-8000-000000000004',
      tenantId: TENANT_ID,
      companyId: COMPANY_ID,
      name: 'BD Monthly Staff',
      frequency: PayScheduleFrequency.monthly,
      cutOffRule: '25th of month',
      cutOffDay: 25,
      paymentDayRule: 'Last working day',
      paymentDay: null,
      currency: 'BDT',
      autoProcess: true,
      isDefault: false,
      status: PayScheduleStatus.active,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });

    const res = await service.remove(COMPANY_ID, '40000000-0000-4000-8000-000000000004', USER);
    expect(res).toEqual({ deleted: true, id: '40000000-0000-4000-8000-000000000004' });
    expect(tx.employee.updateMany).toHaveBeenCalled();
    expect(tx.paySchedule.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ deletedAt: expect.any(Date), isDefault: false }),
      }),
    );
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'delete', module: 'payroll' }),
      tx,
    );
  });

  it('throws NotFoundException when deleting missing or foreign schedule', async () => {
    const { service, prisma } = buildService();
    prisma.unscoped.paySchedule.findFirst.mockResolvedValue(null);

    await expect(
      service.remove(COMPANY_ID, '99999999-0000-4000-8000-000000000099', USER),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
