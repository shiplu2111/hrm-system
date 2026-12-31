import { PrismaClient, RuleVersionStatus, CountryStatus, CountryRuleType } from '@prisma/client';
import {
  getDefaultEmploymentTerminationForCountry,
  getDefaultPublicHolidaysForCountry,
  getDefaultStatutoryLeavesForCountry,
  getDefaultWorkingHoursOtForCountry,
} from '@hrm/shared-types';

function buildBdTaxBracketsForThreshold(taxFreeThreshold: number) {
  const t0 = taxFreeThreshold;
  const t1 = t0 + 100_000;
  const t2 = t1 + 400_000;
  const t3 = t2 + 500_000;
  const t4 = t3 + 500_000;
  const t5 = t4 + 2_000_000;
  return [
    { from: 0, to: t0, rate: 0, fixedAmount: 0 },
    { from: t0, to: t1, rate: 5, fixedAmount: 0 },
    { from: t1, to: t2, rate: 10, fixedAmount: 5_000 },
    { from: t2, to: t3, rate: 15, fixedAmount: 45_000 },
    { from: t3, to: t4, rate: 20, fixedAmount: 120_000 },
    { from: t4, to: t5, rate: 25, fixedAmount: 220_000 },
    { from: t5, to: null, rate: 30, fixedAmount: 720_000 },
  ];
}

function buildBdFilingStatuses(thresholds: {
  general: number;
  femaleSenior: number;
  disabledThirdGender: number;
  freedomFighter: number;
}) {
  return [
    {
      statusKey: 'general',
      label: `General Taxpayer (BDT ${(thresholds.general / 1000).toFixed(0)}k Zero-Tax)`,
      brackets: buildBdTaxBracketsForThreshold(thresholds.general),
    },
    {
      statusKey: 'female_senior',
      label: `Women & Senior Citizen 65+ (BDT ${(thresholds.femaleSenior / 1000).toFixed(0)}k Zero-Tax)`,
      brackets: buildBdTaxBracketsForThreshold(thresholds.femaleSenior),
    },
    {
      statusKey: 'disabled_third_gender',
      label: `Physically Challenged & Third Gender (BDT ${(thresholds.disabledThirdGender / 1000).toFixed(0)}k Zero-Tax)`,
      brackets: buildBdTaxBracketsForThreshold(thresholds.disabledThirdGender),
    },
    {
      statusKey: 'freedom_fighter',
      label: `Gazetted War-Wounded Freedom Fighter (BDT ${(thresholds.freedomFighter / 1000).toFixed(0)}k Zero-Tax)`,
      brackets: buildBdTaxBracketsForThreshold(thresholds.freedomFighter),
    },
  ];
}

const BD_TAX_RULE_ID_FY24 = '10000000-0000-4000-8000-00000000b101';
const BD_TAX_RULE_ID_FY25 = '10000000-0000-4000-8000-00000000b102';
const BD_TAX_BRACKET_ID_FY24 = '10000000-0000-4000-8000-00000000b201';
const BD_TAX_BRACKET_ID_FY25 = '10000000-0000-4000-8000-00000000b202';
const BD_RULE_PF_ID = '10000000-0000-4000-8000-00000000b103';
const BD_RULE_OT_ID = '10000000-0000-4000-8000-00000000b104';
const BD_RULE_LEAVE_ID = '10000000-0000-4000-8000-00000000b105';
const BD_RULE_HOLIDAY_ID = '10000000-0000-4000-8000-00000000b106';
const BD_RULE_EMPLOYMENT_ID = '10000000-0000-4000-8000-00000000b107';
const BD_RULE_PAYROLL_ID = '10000000-0000-4000-8000-00000000b108';

export async function seedBangladesh(prisma: PrismaClient): Promise<void> {
  const existingBd = await prisma.country.findFirst({
    where: { isoCode: { in: ['BD', 'BGD'] } },
  });

  const country = existingBd
    ? await prisma.country.update({
        where: { id: existingBd.id },
        data: {
          name: 'Bangladesh',
          currency: 'BDT',
          timezone: 'Asia/Dhaka',
          dateFormat: 'DD/MM/YYYY',
          defaultFinancialYearStart: '07-01',
          defaultPayFrequency: 'monthly',
          status: CountryStatus.active,
        },
      })
    : await prisma.country.create({
        data: {
          name: 'Bangladesh',
          isoCode: 'BD',
          currency: 'BDT',
          timezone: 'Asia/Dhaka',
          dateFormat: 'DD/MM/YYYY',
          defaultFinancialYearStart: '07-01',
          defaultPayFrequency: 'monthly',
          status: CountryStatus.active,
        },
      });

  const fy24TaxPayload = {
    currency: 'BDT',
    taxYear: 2025,
    hasFilingStatuses: true,
    brackets: buildBdTaxBracketsForThreshold(350_000),
    filingStatuses: buildBdFilingStatuses({
      general: 350_000,
      femaleSenior: 400_000,
      disabledThirdGender: 475_000,
      freedomFighter: 500_000,
    }),
    ruleConfig: {
      salaryExemption: {
        mode: 'min_fraction_or_cap',
        divisor: 3,
        capAmount: 450_000,
      },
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
      autoWithholdInPayroll: false,
    },
  };

  const fy25TaxPayload = {
    currency: 'BDT',
    taxYear: 2026,
    hasFilingStatuses: true,
    brackets: buildBdTaxBracketsForThreshold(350_000),
    filingStatuses: buildBdFilingStatuses({
      general: 350_000,
      femaleSenior: 400_000,
      disabledThirdGender: 475_000,
      freedomFighter: 500_000,
    }),
    ruleConfig: {
      salaryExemption: {
        mode: 'min_fraction_or_cap',
        divisor: 3,
        capAmount: 500_000,
      },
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
      autoWithholdInPayroll: false,
    },
  };

  await prisma.taxBracket.upsert({
    where: { id: BD_TAX_BRACKET_ID_FY24 },
    create: {
      id: BD_TAX_BRACKET_ID_FY24,
      countryId: country.id,
      taxYear: 2025,
      bracketJson: fy24TaxPayload as any,
      effectiveFrom: new Date('2024-07-01T00:00:00.000Z'),
      effectiveTo: new Date('2025-06-30T00:00:00.000Z'),
      status: RuleVersionStatus.published,
      sourceReference: 'NBR Income Tax Act 2023 & Finance Act 2024 (AY 2025-26)',
      changeNote: '1/3rd salary exemption capped at BDT 450,000; 15%/3% investment rebate; zone min tax.',
    },
    update: {
      countryId: country.id,
      taxYear: 2025,
      bracketJson: fy24TaxPayload as any,
      effectiveFrom: new Date('2024-07-01T00:00:00.000Z'),
      effectiveTo: new Date('2025-06-30T00:00:00.000Z'),
      status: RuleVersionStatus.published,
      sourceReference: 'NBR Income Tax Act 2023 & Finance Act 2024 (AY 2025-26)',
    },
  });

  await prisma.taxBracket.upsert({
    where: { id: BD_TAX_BRACKET_ID_FY25 },
    create: {
      id: BD_TAX_BRACKET_ID_FY25,
      countryId: country.id,
      taxYear: 2026,
      bracketJson: fy25TaxPayload as any,
      effectiveFrom: new Date('2025-07-01T00:00:00.000Z'),
      effectiveTo: null,
      status: RuleVersionStatus.published,
      sourceReference: 'NBR Income Tax Act 2023 & Finance Ordinance 2025',
      changeNote: '1/3rd salary exemption cap raised to BDT 500,000; 15%/3% investment rebate; zone min tax.',
    },
    update: {
      countryId: country.id,
      taxYear: 2026,
      bracketJson: fy25TaxPayload as any,
      effectiveFrom: new Date('2025-07-01T00:00:00.000Z'),
      effectiveTo: null,
      status: RuleVersionStatus.published,
      sourceReference: 'NBR Income Tax Act 2023 & Finance Ordinance 2025',
    },
  });

  const upsertRule = async (params: {
    id: string;
    ruleType: CountryRuleType;
    payload: unknown;
    effectiveFrom: Date;
    effectiveTo: Date | null;
    sourceReference: string;
    changeNote: string;
  }) => {
    await prisma.countryRule.upsert({
      where: { id: params.id },
      create: {
        id: params.id,
        countryId: country.id,
        ruleType: params.ruleType,
        version: 1,
        payload: params.payload as any,
        effectiveFrom: params.effectiveFrom,
        effectiveTo: params.effectiveTo,
        status: RuleVersionStatus.published,
        sourceReference: params.sourceReference,
        changeNote: params.changeNote,
      },
      update: {
        countryId: country.id,
        ruleType: params.ruleType,
        payload: params.payload as any,
        effectiveFrom: params.effectiveFrom,
        effectiveTo: params.effectiveTo,
        status: RuleVersionStatus.published,
        sourceReference: params.sourceReference,
        changeNote: params.changeNote,
      },
    });
  };

  await upsertRule({
    id: BD_TAX_RULE_ID_FY24,
    ruleType: 'tax',
    payload: fy24TaxPayload,
    effectiveFrom: new Date('2024-07-01T00:00:00.000Z'),
    effectiveTo: new Date('2025-06-30T00:00:00.000Z'),
    sourceReference: 'NBR Income Tax Act 2023 & Finance Act 2024',
    changeNote: 'FY 2024-25 statutory TDS slabs and salary exemptions.',
  });

  await upsertRule({
    id: BD_TAX_RULE_ID_FY25,
    ruleType: 'tax',
    payload: fy25TaxPayload,
    effectiveFrom: new Date('2025-07-01T00:00:00.000Z'),
    effectiveTo: null,
    sourceReference: 'NBR Finance Ordinance 2025',
    changeNote: 'FY 2025-26+ statutory TDS slabs with BDT 500,000 1/3rd cap.',
  });

  await upsertRule({
    id: BD_RULE_PF_ID,
    ruleType: 'social_security',
    payload: {
      schemeName: 'Recognized Provident Fund (RPF)',
      contributionBase: 'basic',
      employeeContributionRate: 0,
      employerContributionRate: 0,
      recognizedProvidentFund: true,
      notes: 'Bangladesh Labour Act 2006 (§264): Company Policy enables 8%-10% of Basic matched employer + employee PF.',
    },
    effectiveFrom: new Date('2024-07-01T00:00:00.000Z'),
    effectiveTo: null,
    sourceReference: 'Bangladesh Labour Act 2006 §264',
    changeNote: 'Default opt-in RPF scheme on Basic salary.',
  });

  await upsertRule({
    id: BD_RULE_OT_ID,
    ruleType: 'ot',
    payload: getDefaultWorkingHoursOtForCountry('BGD'),
    effectiveFrom: new Date('2024-07-01T00:00:00.000Z'),
    effectiveTo: null,
    sourceReference: 'Bangladesh Labour Act 2006 §100, §102, §103, §108',
    changeNote: '48h standard week, Friday weekend, Basic / 208 * 2.0x OT rate.',
  });

  await upsertRule({
    id: BD_RULE_LEAVE_ID,
    ruleType: 'leave',
    payload: { rules: getDefaultStatutoryLeavesForCountry('BGD') },
    effectiveFrom: new Date('2024-07-01T00:00:00.000Z'),
    effectiveTo: null,
    sourceReference: 'Bangladesh Labour Act 2006 §115-118, §46',
    changeNote: 'Earned 18d, Casual 10d, Sick 14d, Maternity 112d, Festival 11d.',
  });

  await upsertRule({
    id: BD_RULE_HOLIDAY_ID,
    ruleType: 'public_holiday',
    payload: getDefaultPublicHolidaysForCountry('BGD', 2026),
    effectiveFrom: new Date('2026-01-01T00:00:00.000Z'),
    effectiveTo: null,
    sourceReference: 'Bangladesh Labour Act 2006 §118 & Gazette 2026',
    changeNote: 'Bangladesh statutory public & festival holidays.',
  });

  await upsertRule({
    id: BD_RULE_EMPLOYMENT_ID,
    ruleType: 'employment_rules',
    payload: getDefaultEmploymentTerminationForCountry('BGD'),
    effectiveFrom: new Date('2024-07-01T00:00:00.000Z'),
    effectiveTo: null,
    sourceReference: 'Bangladesh Labour Act 2006 §2(10), §20, §26, §27',
    changeNote: 'Gratuity 30d/45d Basic basis + 120d notice + 30d final settlement.',
  });

  await upsertRule({
    id: BD_RULE_PAYROLL_ID,
    ruleType: 'payroll',
    payload: {
      festivalBonusesPerYear: 2,
      bonusMultiplierPerFestival: 1,
      bonusBase: 'basic',
      fullEligibilityMonths: 12,
      probationMonths: 6,
      prorateBetweenProbationAndFull: false,
      leaveEncashmentDaysInMonthBasis: 30,
      minimumWageMonthlyBdt: 12_500,
    },
    effectiveFrom: new Date('2024-07-01T00:00:00.000Z'),
    effectiveTo: null,
    sourceReference: 'Bangladesh Labour Rules 2015 Rule 111(5)',
    changeNote: '2 festival bonuses/year (100% Basic after 12m continuous service); 30-day leave encashment basis.',
  });

  console.log(`Seeded & activated Bangladesh (${country.isoCode}) statutory rules and FY24/FY25+ NBR tax brackets.`);
}

if (require.main === module) {
  const prisma = new PrismaClient();
  seedBangladesh(prisma)
    .then(async () => {
      await prisma.$disconnect();
    })
    .catch(async (err) => {
      console.error('Failed to seed Bangladesh statutory rules:', err);
      await prisma.$disconnect();
      process.exit(1);
    });
}
