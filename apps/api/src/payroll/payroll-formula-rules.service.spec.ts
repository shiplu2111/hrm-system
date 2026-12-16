import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { PayrollFormulaRulesService } from './payroll-formula-rules.service';

const TENANT_ID = '10000000-0000-4000-8000-000000000001';
const COMPANY_ID = '20000000-0000-4000-8000-000000000002';
const COUNTRY_ID = '30000000-0000-4000-8000-000000000003';
const USER = { id: '40000000-0000-4000-8000-000000000004', email: 'admin@test.io' } as never;

describe('PayrollFormulaRulesService', () => {
  const build = () => {
    const tx = {
      payrollRule: {
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
    };
    const prisma = {
      unscoped: {
        company: {
          findFirst: jest.fn().mockResolvedValue({
            id: COMPANY_ID,
            tenantId: TENANT_ID,
            countryId: COUNTRY_ID,
            payrollBaseCurrency: 'BDT',
            country: { currency: 'BDT', isoCode: 'BGD' },
          }),
        },
        payrollRule: {
          findMany: jest.fn().mockResolvedValue([]),
          findFirst: jest.fn().mockResolvedValue(null),
        },
        $transaction: jest.fn((cb: (c: typeof tx) => Promise<unknown>) => cb(tx)),
      },
    };
    const companyScope = {
      assertCompanyInTenant: jest.fn().mockResolvedValue({ id: COMPANY_ID, tenantId: TENANT_ID }),
    };
    const auditService = {
      log: jest.fn().mockResolvedValue(undefined),
    };
    const service = new PayrollFormulaRulesService(
      prisma as never,
      companyScope as never,
      auditService as never,
    );
    return { service, prisma, tx, auditService };
  };

  it('lists empty rules cleanly with company currency & allowed variables', async () => {
    const { service } = build();
    const res = await service.list(COMPANY_ID);
    expect(res.rules).toEqual([]);
    expect(res.defaultCurrency).toBe('BDT');
    expect(res.companyCountryIso).toBe('BGD');
    expect(res.variables.length).toBeGreaterThan(5);
  });

  it('creates an effective-dated formula rule and writes audit log', async () => {
    const { service, tx, auditService } = build();
    const now = new Date();
    tx.payrollRule.create.mockImplementation(async ({ data }) => ({
      id: '50000000-0000-4000-8000-000000000005',
      companyId: COMPANY_ID,
      countryId: null,
      ruleJson: data.ruleJson,
      effectiveFrom: data.effectiveFrom,
      effectiveTo: data.effectiveTo,
      createdAt: now,
      updatedAt: now,
      country: null,
    }));

    const created = await service.create(
      COMPANY_ID,
      {
        name: 'Holiday Overtime 2x',
        category: 'Overtime',
        conditionText: 'employee.worked_hours > shift.standard_hours',
        actionText: '(employee.worked_hours - shift.standard_hours) * employee.hourly_rate * 2',
        effectiveFrom: '2026-01-01',
      },
      USER,
    );

    expect(created.version).toBe('v1.0');
    expect(created.scope).toBe('company');
    expect(created.formulaAst.version).toBe(1);
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: TENANT_ID, action: 'create', module: 'payroll' }),
      tx,
    );
  });

  it('evaluates sandbox formulas dynamically using Decimal interpreter', async () => {
    const { service } = build();
    const result = await service.evaluate(COMPANY_ID, {
      conditionText: 'employee.worked_hours > shift.standard_hours',
      actionText: '(employee.worked_hours - shift.standard_hours) * employee.hourly_rate * 1.5',
      inputs: { workedHours: 11, standardHours: 8, hourlyRate: 100 },
    });

    expect(result.conditionMet).toBe(true);
    expect(result.amount).toBe('450.00');
    expect(result.currency).toBe('BDT');
  });

  it('prevents editing country-scoped read-only rules directly', async () => {
    const { service, prisma } = build();
    prisma.unscoped.payrollRule.findFirst.mockResolvedValue({
      id: '60000000-0000-4000-8000-000000000006',
      companyId: null,
      countryId: COUNTRY_ID,
      ruleJson: { kind: 'formula', name: 'Statutory Minimum OT', version: 'v1.0' },
      effectiveFrom: new Date('2025-01-01'),
      effectiveTo: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      country: { name: 'Bangladesh', isoCode: 'BGD' },
    });

    await expect(
      service.update(COMPANY_ID, '60000000-0000-4000-8000-000000000006', { name: 'Hacked' }, USER),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects invalid formula expressions cleanly', async () => {
    const { service } = build();
    await expect(
      service.evaluate(COMPANY_ID, { actionText: 'invalid_var * 2' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
