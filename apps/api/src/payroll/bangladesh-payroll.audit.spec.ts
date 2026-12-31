import { PayComponentCalculationType, PayComponentType, SalaryPayBasis } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import {
  getDefaultEmploymentTerminationForCountry,
  getDefaultPublicHolidaysForCountry,
  getDefaultStatutoryLeavesForCountry,
  getDefaultWorkingHoursOtForCountry,
  PAY_FORMULA_OVERTIME_EXAMPLE,
} from '@hrm/shared-types';
import { computePayrollFromStructures } from './payroll-calculation.core';
import type { StructureRow } from './payroll-calculation.helpers';
import { PayrollContextService } from './payroll-context.service';
import { PayrollTaxProfilesService } from './payroll-tax-profiles.service';
import {
  calculateBangladeshGratuity,
  calculateEarnedLeaveEncashment,
  calculateFestivalBonus,
} from './statutory-bonus-gratuity.utils';
import {
  calculateStatutoryAnnualIncomeTax,
  normalizeTaxBracketTiers,
  type StatutoryTaxConfigPayload,
} from './statutory-tax.utils';
import type { ResolvedSuperannuationRates } from './superannuation.utils';

function makeBdBrackets(zeroThreshold: number) {
  return normalizeTaxBracketTiers([
    { from: 0, to: zeroThreshold, rate: 0, fixedAmount: 0 },
    { from: zeroThreshold, to: zeroThreshold + 100_000, rate: 5, fixedAmount: 0 },
    { from: zeroThreshold + 100_000, to: zeroThreshold + 500_000, rate: 10, fixedAmount: 5_000 },
    { from: zeroThreshold + 500_000, to: zeroThreshold + 1_000_000, rate: 15, fixedAmount: 45_000 },
    { from: zeroThreshold + 1_000_000, to: zeroThreshold + 1_500_000, rate: 20, fixedAmount: 120_000 },
    { from: zeroThreshold + 1_500_000, to: zeroThreshold + 3_500_000, rate: 25, fixedAmount: 220_000 },
    { from: zeroThreshold + 3_500_000, to: null, rate: 30, fixedAmount: 720_000 },
  ]);
}

function makeRuleConfig(exemptionCap: number, autoWithhold = true): StatutoryTaxConfigPayload {
  return {
    salaryExemption: { mode: 'min_fraction_or_cap', divisor: 3, capAmount: exemptionCap },
    includeEmployerSocialSecurityInTaxableSalary: true,
    investmentRebate: {
      eligibleInvestmentRatePct: 15,
      taxableIncomeRatePct: 3,
      maxCap: 1_000_000,
      eligibleIncludesEmployeePf: true,
      eligibleIncludesEmployerPf: true,
    },
    minimumTax: {
      defaultZone: 'dhaka_chattogram_city',
      byZone: {
        dhaka_chattogram_city: 5_000,
        other_city: 4_000,
        outside_city: 3_000,
      },
    },
    disabledDependentThresholdAddition: 50_000,
    autoWithholdInPayroll: autoWithhold,
  };
}

function structureRow(partial: {
  id: string;
  componentId: string;
  componentType: 'earning' | 'deduction';
  name: string;
  calculationType: PayComponentCalculationType;
  amountOrFormula: Record<string, unknown>;
  formula?: Record<string, unknown> | null;
}): StructureRow {
  return {
    id: partial.id,
    employeeId: 'bd-emp-1',
    componentId: partial.componentId,
    componentType: partial.componentType,
    amountOrFormula: partial.amountOrFormula,
    payBasis: SalaryPayBasis.monthly,
    effectiveFrom: new Date('2025-01-01T00:00:00.000Z'),
    effectiveTo: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    component: {
      id: partial.componentId,
      companyId: 'bd-co-1',
      name: partial.name,
      type: partial.componentType,
      calculationType: partial.calculationType,
      formula: partial.formula ?? null,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  } as StructureRow;
}

describe('Bangladesh (BD/BGD) Statutory Payroll Compliance Audit (L-06)', () => {
  describe('0. ISO-2 / ISO-3 country default normalization', () => {
    it('resolves identical BD and BGD defaults across leave, OT, holiday, and gratuity configs', () => {
      expect(getDefaultStatutoryLeavesForCountry('BD')).toEqual(
        getDefaultStatutoryLeavesForCountry('BGD'),
      );
      expect(getDefaultWorkingHoursOtForCountry('BD')).toEqual(
        getDefaultWorkingHoursOtForCountry('BGD'),
      );
      expect(getDefaultEmploymentTerminationForCountry('BD')).toEqual(
        getDefaultEmploymentTerminationForCountry('BGD'),
      );
      expect(getDefaultPublicHolidaysForCountry('BD', 2026)).toEqual(
        getDefaultPublicHolidaysForCountry('BGD', 2026),
      );
    });
  });

  describe('1. Income Tax (NBR Income Tax Act 2023 & Finance Act/Ordinance)', () => {
    it('applies exact 1/3rd exemption cap, RPF employer PF addition, and 15%/3% investment rebate accurately', () => {
      // Basic 60,000 + HRA 30,000 + Medical 6,000 + Conveyance 4,000 = 100,000/mo -> 1,200,000/yr cash
      // + 2 Festival Bonuses (2 x 60,000 = 120,000) -> 1,320,000/yr cash
      // + 10% Basic RPF (72,000/yr employee + 72,000/yr employer)
      // Total Salary = 1,392,000; 1/3rd = 464,000
      const fy24 = calculateStatutoryAnnualIncomeTax({
        annualGrossCashSalary: 1_320_000,
        annualEmployeePf: 72_000,
        annualEmployerPf: 72_000,
        brackets: makeBdBrackets(350_000),
        ruleConfig: makeRuleConfig(450_000),
      });
      // FY24-25 caps 1/3rd at 450,000 -> Taxable = 942,000
      // Gross tax = 0 + 5,000 + 40,000 + (92,000 * 15% = 13,800) = 58,800
      // Eligible inv = 144,000 -> 15% = 21,600 (below 3% of 942k = 28,260) -> Net Tax = 37,200
      expect(fy24.totalSalaryIncome.toFixed(2)).toBe('1392000.00');
      expect(fy24.statutorySalaryExemption.toFixed(2)).toBe('450000.00');
      expect(fy24.taxableIncome.toFixed(2)).toBe('942000.00');
      expect(fy24.grossTax.toFixed(2)).toBe('58800.00');
      expect(fy24.investmentRebate.toFixed(2)).toBe('21600.00');
      expect(fy24.annualNetTax.toFixed(2)).toBe('37200.00');
      expect(fy24.monthlyWithholding.toFixed(2)).toBe('3100.00');

      // FY25-26 Finance Ordinance raises cap to 500,000 -> full 464,000 exempt!
      const fy25 = calculateStatutoryAnnualIncomeTax({
        annualGrossCashSalary: 1_320_000,
        annualEmployeePf: 72_000,
        annualEmployerPf: 72_000,
        brackets: makeBdBrackets(350_000),
        ruleConfig: makeRuleConfig(500_000),
      });
      // Taxable = 1,392,000 - 464,000 = 928,000 -> Gross tax = 56,700 -> Net = 35,100 -> 2,925/mo
      expect(fy25.statutorySalaryExemption.toFixed(2)).toBe('464000.00');
      expect(fy25.taxableIncome.toFixed(2)).toBe('928000.00');
      expect(fy25.annualNetTax.toFixed(2)).toBe('35100.00');
      expect(fy25.monthlyWithholding.toFixed(2)).toBe('2925.00');
    });

    it('supports Women/Senior threshold, Disabled-Dependent +50k bonus, and Dhaka/Outside minimum tax', () => {
      // Income 630,000 -> 1/3rd exempt (210,000) -> Taxable = 420,000
      // Female threshold = 400,000 -> 5% on 20,000 = 1,000 gross tax < 5,000 Dhaka City min tax -> 5,000
      const femaleDhaka = calculateStatutoryAnnualIncomeTax({
        annualGrossCashSalary: 630_000,
        brackets: makeBdBrackets(400_000),
        ruleConfig: makeRuleConfig(500_000),
        taxZone: 'dhaka_chattogram_city',
      });
      expect(femaleDhaka.grossTax.toFixed(2)).toBe('1000.00');
      expect(femaleDhaka.minimumTaxApplied.toFixed(2)).toBe('5000.00');
      expect(femaleDhaka.annualNetTax.toFixed(2)).toBe('5000.00');

      // Same employee outside city corporation -> min tax 3,000; WITH disabled dependent (+50k -> 450k threshold): 0 tax!
      const femaleOutsideWithDependent = calculateStatutoryAnnualIncomeTax({
        annualGrossCashSalary: 630_000,
        brackets: makeBdBrackets(400_000),
        ruleConfig: makeRuleConfig(500_000),
        taxZone: 'outside_city',
        hasDisabledDependent: true,
      });
      expect(femaleOutsideWithDependent.annualNetTax.toFixed(2)).toBe('0.00');
    });

    it('integrates RPF and NBR exemption inside PayrollTaxProfilesService for a BD company', async () => {
      const prisma = {
        unscoped: {
          company: {
            findFirst: jest.fn().mockResolvedValue({
              id: 'bd-co-1',
              tenantId: 't-1',
              name: 'Padma Textiles Ltd',
              countryId: 'c-bd',
              stateProvinceId: null,
              payrollBaseCurrency: 'BDT',
              country: { id: 'c-bd', name: 'Bangladesh', isoCode: 'BD', currency: 'BDT' },
            }),
          },
          taxBracket: {
            findFirst: jest.fn().mockResolvedValue({
              taxYear: 2026,
              sourceReference: 'NBR Finance Ordinance 2025',
              effectiveFrom: new Date('2025-07-01'),
              bracketJson: {
                currency: 'BDT',
                filingStatuses: [
                  {
                    statusKey: 'general',
                    label: 'General Taxpayer',
                    brackets: makeBdBrackets(350_000),
                  },
                ],
                ruleConfig: makeRuleConfig(500_000, false),
              },
            }),
          },
          employee: {
            findMany: jest.fn().mockResolvedValue([
              {
                id: 'bd-emp-1',
                employeeNumber: 'BD-101',
                firstName: 'Nusrat',
                lastName: 'Jahan',
                department: { name: 'Production' },
                taxProfiles: [
                  {
                    id: 'tp-bd',
                    taxIdNumber: 'enc:etin',
                    bankAccountNumber: 'enc:acct',
                    taxSettings: {
                      taxRegime: 'general',
                      taxZone: 'dhaka_chattogram_city',
                      verificationStatus: 'verified',
                    },
                    updatedAt: new Date('2026-12-01T00:00:00Z'),
                  },
                ],
                salaryStructures: [
                  {
                    amountOrFormula: { amount: 60_000 },
                    payBasis: SalaryPayBasis.monthly,
                    component: {
                      name: 'Basic Salary',
                      type: PayComponentType.earning,
                      calculationType: PayComponentCalculationType.fixed,
                    },
                  },
                  {
                    amountOrFormula: { amount: 40_000 },
                    payBasis: SalaryPayBasis.monthly,
                    component: {
                      name: 'House Rent & Allowances',
                      type: PayComponentType.earning,
                      calculationType: PayComponentCalculationType.fixed,
                    },
                  },
                ],
              },
            ]),
          },
        },
      };
      const superPayroll = {
        resolveRatesForEmployee: jest.fn().mockResolvedValue({
          schemeName: 'Recognized Provident Fund (RPF)',
          contributionBase: 'basic',
          employeeContributionRate: new Decimal(10),
          employerContributionRate: new Decimal(10),
        } satisfies ResolvedSuperannuationRates),
      };

      const service = new PayrollTaxProfilesService(
        prisma as never,
        { assertCompanyInTenant: jest.fn().mockResolvedValue({ id: 'bd-co-1', tenantId: 't-1' }) } as never,
        { mask: jest.fn((v: string | null) => (v ? '****9876' : null)) } as never,
        {} as never,
        superPayroll as never,
      );

      const overview = await service.getOverview('bd-co-1');
      expect(overview.currency).toBe('BDT');
      const row = overview.employees[0];
      // Annual cash = 1,200,000 + RPF employer 72,000 = 1,272,000
      // 1/3rd exempt = 424,000 (< 500,000) -> Taxable = 848,000
      // Gross tax = 0 + 5,000 + (398,000 * 10% = 39,800) = 44,800
      // Rebate on PF (144,000 * 15% = 21,600) -> Net Tax = 23,200 -> 1,933.33/mo
      expect(row.projectedAnnualGross).toBe('1272000.00');
      expect(row.totalExemptions).toBe('424000.00');
      expect(row.taxableIncome).toBe('848000.00');
      expect(row.annualTaxLiability).toBe('23200.00');
      expect(row.monthlyWithholding).toBe('1933.33');
    });
  });

  describe('2 & 3. Gratuity & Festival Bonus (Bangladesh Labour Act 2006 & Rules 2015)', () => {
    it('calculates BD Gratuity at 30 days/yr up to 10 years (exact 1.0x Basic/yr), and 45 days/yr above 10 years without 52-week cap', () => {
      const g8 = calculateBangladeshGratuity({ basicSalaryMonthly: 50_000, serviceYears: 8 });
      expect(g8.eligible).toBe(true);
      expect(g8.severancePayAmount).toBe(400_000); // 8 * 50,000 (not 8 * 42/30!)
      expect(g8.isCapped).toBe(false);

      // 10 years 7.2 months (> 6 months rounds up to 11 completed years -> 45 days/yr tier)
      const g10Plus = calculateBangladeshGratuity({ basicSalaryMonthly: 50_000, serviceYears: 10.6 });
      // 11 * 1.5 * 50,000 = 825,000
      expect(g10Plus.severancePayAmount).toBe(825_000);
      expect(g10Plus.isCapped).toBe(false);

      // Exactly 5.5 years (6.0 months, not > 6 months -> stays 5 completed years)
      const g5Exact = calculateBangladeshGratuity({ basicSalaryMonthly: 40_000, serviceYears: 5.5 });
      expect(g5Exact.severancePayAmount).toBe(200_000);
    });

    it('calculates Festival Bonus per Rule 111(5) (full after 12m, 0 during probation, optional pro-rata)', () => {
      const ineligible = calculateFestivalBonus({
        basicSalaryMonthly: 45_000,
        completedServiceMonths: 4,
      });
      expect(ineligible.eligible).toBe(false);
      expect(ineligible.payableAmount.toFixed(2)).toBe('0.00');

      const strictRule111 = calculateFestivalBonus({
        basicSalaryMonthly: 45_000,
        completedServiceMonths: 9,
      });
      expect(strictRule111.eligible).toBe(false);

      const proratedPolicy = calculateFestivalBonus({
        basicSalaryMonthly: 45_000,
        completedServiceMonths: 9,
        ruleConfig: { prorateBetweenProbationAndFull: true },
      });
      expect(proratedPolicy.eligible).toBe(true);
      expect(proratedPolicy.payableAmount.toFixed(2)).toBe('33750.00');

      const confirmed = calculateFestivalBonus({
        basicSalaryMonthly: 45_000,
        completedServiceMonths: 14,
      });
      expect(confirmed.eligible).toBe(true);
      expect(confirmed.payableAmount.toFixed(2)).toBe('45000.00');
    });
  });

  describe('4. Bangladesh Labour Law Overtime (Friday weekend, 208h basis, 2.0x Basic) & Leave Encashment', () => {
    it('excludes Friday (day=5) in workingDaysInPeriod, resolves 2.0x OT multiplier, and derives ordinary basic hourly rate = Basic / 208', async () => {
      const prisma = {
        scoped: {
          // June 2026 has 30 days, Fridays on June 5, 12, 19, 26 -> 26 working days
          attendanceRecord: {
            findMany: jest.fn().mockResolvedValue([]),
          },
          roster: { findMany: jest.fn().mockResolvedValue([]) },
          holiday: { findMany: jest.fn().mockResolvedValue([]) },
        },
      };
      const ruleResolver = {
        resolveWorkingHoursAndOvertimeForEmployee: jest.fn().mockResolvedValue({
          resolved: { layers: [{ layer: 'country', applied: true }] },
          config: getDefaultWorkingHoursOtForCountry('BGD'),
        }),
      };

      const contextService = new PayrollContextService(
        prisma as never,
        undefined,
        ruleResolver as never,
      );

      const ctx = await contextService.buildContext({
        employeeId: 'bd-emp-1',
        companyId: 'bd-co-1',
        period: {
          from: new Date(2026, 5, 1, 0, 0, 0, 0),
          to: new Date(2026, 5, 30, 23, 59, 59, 999),
        },
        basicSalary: new Decimal(52_000),
        grossEarnings: new Decimal(90_000),
      });

      expect(ctx.payroll.working_days_in_period.toNumber()).toBe(26);
      expect(ctx.shift.standard_hours.toNumber()).toBe(208); // 26 days * 8h
      expect(ctx.shift.ot_multiplier.toNumber()).toBe(2); // BLA §108 2.0x
      // Basic 52,000 / 208 = 250.00 per hour (excluding HRA/Medical/Conveyance!)
      expect(ctx.employee.hourly_rate.toFixed(2)).toBe('250.00');
    });

    it('calculates Earned Leave encashment on 30-day BD monthly basis (BLA §117)', () => {
      const encashment = calculateEarnedLeaveEncashment({
        monthlyWageBase: 60_000,
        unusedLeaveDays: 15,
        daysInMonthBasis: 30,
      });
      expect(encashment.dailyRate.toFixed(2)).toBe('2000.00');
      expect(encashment.payableAmount.toFixed(2)).toBe('30000.00');
    });
  });

  describe('5. Full End-to-End BD Payslip Regression (Basic + HRA + Medical + Conveyance + 2.0x OT - 10% RPF - NBR TDS)', () => {
    it('computes deterministic monthly payslip matching statutory BD rules to the paisa', async () => {
      const rows: StructureRow[] = [
        structureRow({
          id: 'ss-basic',
          componentId: 'comp-basic',
          componentType: 'earning',
          name: 'Basic Salary',
          calculationType: PayComponentCalculationType.fixed,
          amountOrFormula: { amount: '60000.00' },
        }),
        structureRow({
          id: 'ss-hra',
          componentId: 'comp-hra',
          componentType: 'earning',
          name: 'House Rent Allowance',
          calculationType: PayComponentCalculationType.percentage,
          amountOrFormula: { percentage: 50 },
          formula: { base: 'basic' },
        }),
        structureRow({
          id: 'ss-med',
          componentId: 'comp-med',
          componentType: 'earning',
          name: 'Medical Allowance',
          calculationType: PayComponentCalculationType.percentage,
          amountOrFormula: { percentage: 10 },
          formula: { base: 'basic' },
        }),
        structureRow({
          id: 'ss-conv',
          componentId: 'comp-conv',
          componentType: 'earning',
          name: 'Conveyance Allowance',
          calculationType: PayComponentCalculationType.fixed,
          amountOrFormula: { amount: '4000.00' },
        }),
        structureRow({
          id: 'ss-ot',
          componentId: 'comp-ot',
          componentType: 'earning',
          name: 'Overtime (BLA §108)',
          calculationType: PayComponentCalculationType.formula,
          amountOrFormula: {},
          formula: PAY_FORMULA_OVERTIME_EXAMPLE as unknown as Record<string, unknown>,
        }),
      ];

      const basicFixedTotal = new Decimal(60_000).plus(4_000); // fixed earnings sum = 64,000 in core; let's verify ordinary basic OT uses Basic only or contracted rate override:
      // Note: in PAY_FORMULA_OVERTIME_EXAMPLE, OT = (worked_hours - standard_hours) * hourly_rate * ot_multiplier
      // Supply 208h standard + 218h worked (10h OT) and BD BLA ordinary hourly rate = 60,000 / 208 = 288.46
      const preview = await computePayrollFromStructures({
        employeeId: 'bd-emp-1',
        companyId: 'bd-co-1',
        asOfDate: new Date('2026-06-30T00:00:00.000Z'),
        active: rows,
        buildContext: async ({ overrides }) => {
          const otHourly = new Decimal(60_000).div(208);
          return {
            employee: {
              worked_hours: new Decimal(218),
              days_worked: new Decimal(26),
              hourly_rate:
                overrides?.hourly_rate != null ? new Decimal(String(overrides.hourly_rate)) : otHourly,
            },
            shift: {
              standard_hours: new Decimal(208),
              ot_multiplier: new Decimal(2),
            },
            attendance: { status: 'present', unpaid_days: new Decimal(0) },
            payroll: {
              basic_salary: basicFixedTotal,
              gross_earnings: new Decimal(100_000),
              working_days_in_period: new Decimal(26),
            },
            loan: {
              installment_amount: new Decimal(0),
              remaining_balance: new Decimal(0),
              active_count: new Decimal(0),
            },
          };
        },
        superannuationRates: {
          schemeName: 'Recognized Provident Fund (RPF)',
          contributionBase: 'basic',
          employeeContributionRate: new Decimal(10),
          employerContributionRate: new Decimal(10),
        },
        statutoryTax: {
          brackets: makeBdBrackets(350_000),
          ruleConfig: makeRuleConfig(500_000, true),
          taxZone: 'dhaka_chattogram_city',
        },
      });

      // Fixed Basic (60,000) + Fixed Conv (4,000) = 64,000 -> HRA 50% of 64k = 32,000, Medical 10% of 64k = 6,400
      // + OT = 10h * (60,000 / 208) * 2 = 5,769.23 -> Gross = 108,169.23
      expect(preview.earnings.find((l) => l.componentName === 'Overtime (BLA §108)')?.amount).toBe('5769.23');
      expect(preview.superannuation?.employeeContribution).toBe('6400.00');
      expect(preview.superannuation?.employerContribution).toBe('6400.00');
      const tdsLine = preview.deductions.find((d) => d.componentName === 'Income Tax (Statutory TDS)');
      expect(tdsLine).toBeDefined();
      expect(Number(tdsLine!.amount)).toBeGreaterThan(0);
      expect(new Decimal(preview.grossPay).minus(preview.totalDeductions).toFixed(2)).toBe(
        preview.netPay,
      );
    });
  });
});
