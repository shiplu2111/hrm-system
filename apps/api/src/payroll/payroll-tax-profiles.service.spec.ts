import { Decimal } from '@prisma/client/runtime/library';
import { PayComponentCalculationType, PayComponentType, SalaryPayBasis } from '@prisma/client';
import {
  calculateProgressiveAnnualTax,
  normalizeTaxBracketTiers,
  PayrollTaxProfilesService,
} from './payroll-tax-profiles.service';

const TENANT_ID = '10000000-0000-4000-8000-000000000001';
const COMPANY_ID = '20000000-0000-4000-8000-000000000002';
const COUNTRY_ID = '30000000-0000-4000-8000-000000000003';
const EMP_ID = '40000000-0000-4000-8000-000000000004';
const USER = { id: '50000000-0000-4000-8000-000000000005', tenantId: TENANT_ID } as never;

describe('PayrollTaxProfilesService', () => {
  it('normalizes decimal & percentage tax brackets and calculates progressive annual tax deterministically', () => {
    const decimalBrackets = normalizeTaxBracketTiers([
      { min: 0, max: 18200, rate: 0 },
      { min: 18201, max: 45000, rate: 0.16 },
      { min: 45001, max: null, rate: 0.3 },
    ]);
    expect(decimalBrackets[1].ratePercent).toBe(16);
    expect(decimalBrackets[2].ratePercent).toBe(30);

    // For 50,000: 0 on [0..18200], 16% on (45000 - 18201 = 26799) = 4287.84, 30% on (50000 - 45001 = 4999) = 1499.70
    const tax = calculateProgressiveAnnualTax(new Decimal(50000), decimalBrackets);
    expect(tax.toFixed(2)).toBe('5787.54');

    const pctBrackets = normalizeTaxBracketTiers([
      { from: 0, to: 350000, rate: 0, fixedAmount: 0 },
      { from: 350000, to: 450000, rate: 5, fixedAmount: 0 },
    ]);
    expect(calculateProgressiveAnnualTax(new Decimal(400000), pctBrackets).toFixed(2)).toBe('2500.00');
  });

  it('loads resolved country statutory brackets, computes masked tax profiles, and exports sanitized CSV', async () => {
    const prisma = {
      unscoped: {
        company: {
          findFirst: jest.fn().mockResolvedValue({
            id: COMPANY_ID,
            tenantId: TENANT_ID,
            name: 'Dhaka Co',
            countryId: COUNTRY_ID,
            stateProvinceId: null,
            payrollBaseCurrency: 'BDT',
            country: { id: COUNTRY_ID, name: 'Bangladesh', isoCode: 'BGD', currency: 'BDT' },
          }),
        },
        taxBracket: {
          findFirst: jest.fn().mockResolvedValue({
            taxYear: 2026,
            sourceReference: 'NBR Finance Act 2026',
            effectiveFrom: new Date('2026-07-01'),
            bracketJson: {
              currency: 'BDT',
              brackets: [
                { from: 0, to: 350000, rate: 0, fixedAmount: 0 },
                { from: 350000, to: 450000, rate: 5, fixedAmount: 0 },
                { from: 450000, to: null, rate: 10, fixedAmount: 5000 },
              ],
            },
          }),
        },
        employee: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: EMP_ID,
              employeeNumber: 'EMP-001',
              firstName: 'Rahim',
              lastName: 'Uddin',
              department: { name: 'Engineering' },
              taxProfiles: [
                {
                  id: 'tp-1',
                  taxIdNumber: 'enc:tin',
                  bankAccountNumber: 'enc:bank',
                  taxSettings: {
                    taxRegime: 'standard',
                    deductions80COrRetirement: 60000,
                    housingExemption: 0,
                    medicalExemption: 0,
                    otherExemptions: 0,
                    verificationStatus: 'verified',
                  },
                  updatedAt: new Date('2026-12-01T00:00:00Z'),
                },
              ],
              salaryStructures: [
                {
                  amountOrFormula: { amount: 50000 },
                  payBasis: SalaryPayBasis.monthly,
                  component: {
                    name: 'Basic Salary',
                    type: PayComponentType.earning,
                    calculationType: PayComponentCalculationType.fixed,
                  },
                },
              ],
            },
          ]),
          findFirst: jest.fn().mockResolvedValue({ id: EMP_ID }),
        },
        employeeTaxProfile: {
          findFirst: jest.fn().mockResolvedValue({ id: 'tp-1', taxSettings: {} }),
        },
      },
    };
    const companyScope = {
      assertCompanyInTenant: jest.fn().mockResolvedValue({ id: COMPANY_ID, tenantId: TENANT_ID }),
    };
    const sensitiveFields = {
      mask: jest.fn((v: string | null) => (v ? '****6789' : null)),
    };
    const employeeTaxProfiles = {
      upsert: jest.fn().mockResolvedValue({ id: 'tp-1' }),
    };

    const service = new PayrollTaxProfilesService(
      prisma as never,
      companyScope as never,
      sensitiveFields as never,
      employeeTaxProfiles as never,
    );

    const overview = await service.getOverview(COMPANY_ID);
    expect(overview.currency).toBe('BDT');
    expect(overview.statutory.taxYear).toBe(2026);
    expect(overview.employees).toHaveLength(1);
    const emp = overview.employees[0];
    expect(emp.maskedTaxId).toBe('****6789');
    expect(emp.projectedAnnualGross).toBe('600000.00');
    expect(emp.totalExemptions).toBe('60000.00');
    expect(emp.taxableIncome).toBe('540000.00');
    // Tax on 540,000: 0 on 350k, 5% on 100k = 5000, 10% on 90k = 9000 -> total 14,000/yr
    expect(emp.annualTaxLiability).toBe('14000.00');
    expect(emp.verificationStatus).toBe('verified');

    const csv = await service.exportCsv(COMPANY_ID);
    expect(csv).toContain('****6789');
    expect(csv).toContain('14000.00');

    await service.updateDeclaration(
      COMPANY_ID,
      EMP_ID,
      { deductions80COrRetirement: 70000, verificationStatus: 'verified' },
      USER,
    );
    expect(employeeTaxProfiles.upsert).toHaveBeenCalledWith(
      EMP_ID,
      expect.objectContaining({
        taxSettings: expect.objectContaining({ deductions80COrRetirement: 70000 }),
      }),
      USER,
      undefined,
    );
  });
});
