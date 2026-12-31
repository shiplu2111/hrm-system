import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  EmploymentStatus,
  PayComponentCalculationType,
  PayComponentType,
  RuleVersionStatus,
  SalaryPayBasis,
} from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import type {
  CompanyEmployeeTaxProfileRow,
  CompanyStatutoryTaxSummary,
  CompanyTaxBracketTier,
  CompanyTaxProfilesOverviewResponse,
  CompanyTaxRegimeOption,
  TaxProfileVerificationStatus,
} from '@hrm/shared-types';
import type { AuthenticatedUser } from '../auth/auth.types';
import { SensitiveFieldService } from '../crypto/sensitive-field.service';
import { PrismaService } from '../database/prisma.service';
import { CompanyScopeService } from '../organization/company-scope.service';
import { EmployeeTaxProfilesService } from './employee-tax-profiles.service';
import type { UpdateCompanyEmployeeTaxDeclarationDto } from './dto/payroll-tax-profiles.dto';
import { SuperannuationPayrollService } from './superannuation-payroll.service';
import {
  calculateProgressiveAnnualTax,
  calculateStatutoryAnnualIncomeTax,
  normalizeTaxBracketTiers,
  type StatutoryTaxConfigPayload,
} from './statutory-tax.utils';
import { formatDateOnly } from './payroll.utils';

export { calculateProgressiveAnnualTax, normalizeTaxBracketTiers };

const ZERO = new Decimal(0);
const TWELVE = new Decimal(12);
const HUNDRED = new Decimal(100);

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

@Injectable()
export class PayrollTaxProfilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly companyScope: CompanyScopeService,
    private readonly sensitiveFields: SensitiveFieldService,
    private readonly employeeTaxProfiles: EmployeeTaxProfilesService,
    @Optional() private readonly superannuationPayroll?: SuperannuationPayrollService,
  ) {}

  async getOverview(companyId: string): Promise<CompanyTaxProfilesOverviewResponse> {
    const company = await this.loadCompanyWithCountry(companyId);
    const todayStr = formatDateOnly(new Date());
    const todayDate = new Date(`${todayStr}T00:00:00.000Z`);

    const { summary: statutory, ruleConfig } = await this.resolveStatutoryTaxWithRule(
      company,
      todayDate,
    );

    const employees = await this.prisma.unscoped.employee.findMany({
      where: {
        tenantId: company.tenantId,
        companyId,
        deletedAt: null,
        employmentStatus: { not: EmploymentStatus.terminated },
      },
      include: {
        department: { select: { name: true } },
        taxProfiles: { orderBy: { updatedAt: 'desc' }, take: 1 },
        salaryStructures: {
          where: {
            effectiveFrom: { lte: todayDate },
            OR: [{ effectiveTo: null }, { effectiveTo: { gte: todayDate } }],
          },
          include: {
            component: {
              select: {
                name: true,
                type: true,
                calculationType: true,
              },
            },
          },
        },
      },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    });

    const rows: CompanyEmployeeTaxProfileRow[] = await Promise.all(
      employees.map(async (emp) => {
        const profile = emp.taxProfiles[0] ?? null;
        const settings = (profile?.taxSettings ?? {}) as Record<string, unknown>;

        const { annualBasic, annualGross } = this.computeProjectedAnnualSalary(
          emp.salaryStructures,
        );
        const d80c = this.toNonNegativeDecimal(settings.deductions80COrRetirement);
        const dHra = this.toNonNegativeDecimal(settings.housingExemption);
        const dMed = this.toNonNegativeDecimal(settings.medicalExemption);
        const dOther = this.toNonNegativeDecimal(settings.otherExemptions);
        const declaredExemptions = d80c.plus(dHra).plus(dMed).plus(dOther);

        let annualEmployeePf = ZERO;
        let annualEmployerPf = ZERO;
        if (this.superannuationPayroll && (ruleConfig?.includeEmployerSocialSecurityInTaxableSalary || ruleConfig?.investmentRebate)) {
          try {
            const pfRates = await this.superannuationPayroll.resolveRatesForEmployee(
              emp.id,
              todayDate,
            );
            if (pfRates) {
              const pfBase = pfRates.contributionBase === 'basic' ? annualBasic : annualGross;
              annualEmployeePf = pfBase.mul(pfRates.employeeContributionRate).div(HUNDRED);
              annualEmployerPf = pfBase.mul(pfRates.employerContributionRate).div(HUNDRED);
            }
          } catch {
            // Optional PF lookup when company/rule incomplete
          }
        }

        const selectedRegimeKey =
          typeof settings.taxRegime === 'string' && settings.taxRegime.trim()
            ? settings.taxRegime.trim()
            : statutory.regimes[0]?.key ?? 'standard';

        const matchedRegime =
          statutory.regimes.find(
            (r) => r.key === selectedRegimeKey || r.label === selectedRegimeKey,
          ) ?? statutory.regimes[0];

        const bracketsToUse = matchedRegime?.brackets.length
          ? matchedRegime.brackets
          : statutory.brackets;

        const taxCalc = calculateStatutoryAnnualIncomeTax({
          annualGrossCashSalary: annualGross,
          annualEmployeePf,
          annualEmployerPf,
          declaredEligibleInvestment: this.toNonNegativeDecimal(
            settings.eligibleInvestments ?? settings.investmentRebateDeclared,
          ),
          declaredManualExemptions: declaredExemptions,
          taxZone: typeof settings.taxZone === 'string' ? settings.taxZone : null,
          hasDisabledDependent: Boolean(settings.hasDisabledDependent),
          brackets: bracketsToUse,
          ruleConfig,
        });

        const rawVerification = settings.verificationStatus;
        const verificationStatus: TaxProfileVerificationStatus = !profile
          ? 'unconfigured'
          : rawVerification === 'verified'
            ? 'verified'
            : 'pending';

        return {
          employeeId: emp.id,
          employeeNumber: emp.employeeNumber,
          employeeName: `${emp.firstName} ${emp.lastName}`.trim(),
          departmentName: emp.department?.name ?? null,
          hasProfile: Boolean(profile),
          maskedTaxId: this.sensitiveFields.mask(profile?.taxIdNumber) ?? '',
          maskedBankAccount: this.sensitiveFields.mask(profile?.bankAccountNumber) ?? '',
          taxRegime: matchedRegime?.label ?? selectedRegimeKey,
          projectedAnnualGross: taxCalc.totalSalaryIncome.toFixed(2),
          exemptionsBreakdown: {
            deductions80COrRetirement: d80c.toFixed(2),
            housingExemption: dHra.toFixed(2),
            medicalExemption: dMed.toFixed(2),
            otherExemptions: dOther.plus(taxCalc.statutorySalaryExemption).toFixed(2),
          },
          totalExemptions: taxCalc.totalExemptions.toFixed(2),
          taxableIncome: taxCalc.taxableIncome.toFixed(2),
          annualTaxLiability: taxCalc.annualNetTax.toFixed(2),
          monthlyWithholding: taxCalc.monthlyWithholding.toFixed(2),
          currency: company.currency,
          verificationStatus,
          updatedAt: profile ? profile.updatedAt.toISOString() : null,
        };
      }),
    );

    return {
      companyId: company.id,
      companyName: company.name,
      currency: company.currency,
      statutory,
      employees: rows,
    };
  }

  async updateDeclaration(
    companyId: string,
    employeeId: string,
    dto: UpdateCompanyEmployeeTaxDeclarationDto,
    user: AuthenticatedUser,
    meta?: { ipAddress?: string; device?: string },
  ): Promise<CompanyEmployeeTaxProfileRow> {
    const scoped = await this.companyScope.assertCompanyInTenant(companyId);
    const employee = await this.prisma.unscoped.employee.findFirst({
      where: {
        id: employeeId,
        tenantId: scoped.tenantId,
        companyId,
        deletedAt: null,
      },
      select: { id: true },
    });
    if (!employee) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Employee not found in this company',
      });
    }

    const existing = await this.prisma.unscoped.employeeTaxProfile.findFirst({
      where: { employeeId },
    });
    const prevSettings = (existing?.taxSettings ?? {}) as Record<string, unknown>;

    const nextSettings: Record<string, unknown> = {
      ...prevSettings,
      ...(dto.taxRegime !== undefined ? { taxRegime: dto.taxRegime.trim() } : {}),
      ...(dto.deductions80COrRetirement !== undefined
        ? { deductions80COrRetirement: dto.deductions80COrRetirement }
        : {}),
      ...(dto.housingExemption !== undefined ? { housingExemption: dto.housingExemption } : {}),
      ...(dto.medicalExemption !== undefined ? { medicalExemption: dto.medicalExemption } : {}),
      ...(dto.otherExemptions !== undefined ? { otherExemptions: dto.otherExemptions } : {}),
      verificationStatus: dto.verificationStatus ?? 'verified',
    };

    const trimmedTaxId =
      dto.taxIdNumber === undefined
        ? undefined
        : dto.taxIdNumber === null
          ? null
          : dto.taxIdNumber.trim() || undefined;

    await this.employeeTaxProfiles.upsert(
      employeeId,
      {
        ...(trimmedTaxId !== undefined ? { taxIdNumber: trimmedTaxId } : {}),
        taxSettings: nextSettings,
      },
      user,
      meta,
    );

    const overview = await this.getOverview(companyId);
    const updatedRow = overview.employees.find((e) => e.employeeId === employeeId);
    if (!updatedRow) {
      throw new BadRequestException({
        code: 'BAD_REQUEST',
        message: 'Unable to reload updated employee tax profile',
      });
    }
    return updatedRow;
  }

  async exportCsv(companyId: string): Promise<string> {
    const overview = await this.getOverview(companyId);
    const header = [
      'Employee Number',
      'Employee Name',
      'Department',
      'Masked Tax ID',
      'Tax Regime',
      'Currency',
      'Projected Annual Gross',
      'Total Exemptions',
      'Taxable Income',
      'Annual Tax Liability',
      'Monthly Withholding',
      'Status',
    ];
    const lines = [header.map(escapeCsvCell).join(',')];
    for (const row of overview.employees) {
      lines.push(
        [
          row.employeeNumber,
          row.employeeName,
          row.departmentName ?? '',
          row.maskedTaxId || 'Not Provided',
          row.taxRegime,
          row.currency,
          row.projectedAnnualGross,
          row.totalExemptions,
          row.taxableIncome,
          row.annualTaxLiability,
          row.monthlyWithholding,
          row.verificationStatus,
        ]
          .map(escapeCsvCell)
          .join(','),
      );
    }
    return lines.join('\n');
  }

  private async loadCompanyWithCountry(companyId: string) {
    const scoped = await this.companyScope.assertCompanyInTenant(companyId);
    const row = await this.prisma.unscoped.company.findFirst({
      where: { id: companyId, tenantId: scoped.tenantId },
      select: {
        id: true,
        tenantId: true,
        name: true,
        countryId: true,
        stateProvinceId: true,
        payrollBaseCurrency: true,
        country: { select: { id: true, name: true, isoCode: true, currency: true } },
      },
    });
    if (!row) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Company not found' });
    }
    return {
      id: row.id,
      tenantId: row.tenantId,
      name: row.name,
      countryId: row.countryId,
      stateProvinceId: row.stateProvinceId,
      currency: row.payrollBaseCurrency ?? row.country.currency ?? 'USD',
      country: row.country,
    };
  }

  private async resolveStatutoryTaxWithRule(
    company: Awaited<ReturnType<PayrollTaxProfilesService['loadCompanyWithCountry']>>,
    asOfDate: Date,
  ): Promise<{ summary: CompanyStatutoryTaxSummary; ruleConfig: StatutoryTaxConfigPayload | null }> {
    // State-specific active published TaxBracket first, then country default published TaxBracket
    const stateBracket = company.stateProvinceId
      ? await this.prisma.unscoped.taxBracket.findFirst({
          where: {
            countryId: company.countryId,
            stateProvinceId: company.stateProvinceId,
            status: RuleVersionStatus.published,
            effectiveFrom: { lte: asOfDate },
            OR: [{ effectiveTo: null }, { effectiveTo: { gte: asOfDate } }],
          },
          orderBy: [{ taxYear: 'desc' }, { effectiveFrom: 'desc' }],
        })
      : null;

    const countryBracket =
      stateBracket ??
      (await this.prisma.unscoped.taxBracket.findFirst({
        where: {
          countryId: company.countryId,
          stateProvinceId: null,
          status: RuleVersionStatus.published,
          effectiveFrom: { lte: asOfDate },
          OR: [{ effectiveTo: null }, { effectiveTo: { gte: asOfDate } }],
        },
        orderBy: [{ taxYear: 'desc' }, { effectiveFrom: 'desc' }],
      }));

    if (countryBracket) {
      const json = (countryBracket.bracketJson ?? {}) as Record<string, unknown>;
      const brackets = normalizeTaxBracketTiers(json.brackets);
      const regimes: CompanyTaxRegimeOption[] = [];

      if (Array.isArray(json.filingStatuses) && json.filingStatuses.length > 0) {
        for (const fs of json.filingStatuses) {
          if (!fs || typeof fs !== 'object') continue;
          const rec = fs as Record<string, unknown>;
          const key = String(rec.statusKey ?? rec.label ?? 'standard');
          const label = String(rec.label ?? key);
          regimes.push({
            key,
            label,
            brackets: normalizeTaxBracketTiers(rec.brackets),
          });
        }
      }

      if (regimes.length === 0) {
        regimes.push({
          key: 'standard',
          label: `${company.country.isoCode} Standard Statutory`,
          brackets,
        });
      }

      const rawRuleCfg =
        json.ruleConfig && typeof json.ruleConfig === 'object'
          ? (json.ruleConfig as StatutoryTaxConfigPayload)
          : json.salaryExemption || json.investmentRebate || json.minimumTax
            ? ({
                salaryExemption: json.salaryExemption ?? null,
                includeEmployerSocialSecurityInTaxableSalary: Boolean(
                  json.includeEmployerSocialSecurityInTaxableSalary,
                ),
                investmentRebate: json.investmentRebate ?? null,
                minimumTax: json.minimumTax ?? null,
                disabledDependentThresholdAddition:
                  typeof json.disabledDependentThresholdAddition === 'number'
                    ? json.disabledDependentThresholdAddition
                    : null,
                autoWithholdInPayroll: Boolean(json.autoWithholdInPayroll),
              } as StatutoryTaxConfigPayload)
            : null;

      return {
        summary: {
          countryId: company.country.id,
          countryName: company.country.name,
          countryIsoCode: company.country.isoCode,
          currency: typeof json.currency === 'string' && json.currency ? json.currency : company.currency,
          taxYear: countryBracket.taxYear,
          sourceLabel:
            countryBracket.sourceReference?.trim() ||
            `${company.country.name} Statutory Tax Slabs`,
          effectiveFrom: formatDateOnly(countryBracket.effectiveFrom),
          brackets,
          regimes,
        },
        ruleConfig: rawRuleCfg,
      };
    }

    return {
      summary: {
        countryId: company.country.id,
        countryName: company.country.name,
        countryIsoCode: company.country.isoCode,
        currency: company.currency,
        taxYear: null,
        sourceLabel: `No published tax brackets configured for ${company.country.name}`,
        effectiveFrom: null,
        brackets: [],
        regimes: [
          {
            key: 'standard',
            label: `${company.country.isoCode} Standard Statutory`,
            brackets: [],
          },
        ],
      },
      ruleConfig: null,
    };
  }

  private computeProjectedAnnualSalary(
    structures: Array<{
      amountOrFormula: unknown;
      payBasis: SalaryPayBasis;
      component: { name: string; type: PayComponentType; calculationType: PayComponentCalculationType };
    }>,
  ): { annualBasic: Decimal; annualGross: Decimal } {
    let basicMonthly = ZERO;
    const earnings = structures.filter((s) => s.component.type === PayComponentType.earning);

    // First find fixed components to support percentage-of-basic allowances
    for (const s of earnings) {
      if (s.component.calculationType === PayComponentCalculationType.fixed) {
        const monthly = this.fixedMonthlyAmount(s.amountOrFormula, s.payBasis);
        if (s.component.name.toUpperCase().includes('BASIC')) {
          basicMonthly = basicMonthly.plus(monthly);
        }
      }
    }

    let totalMonthly = ZERO;
    for (const s of earnings) {
      const cfg = (s.amountOrFormula ?? {}) as Record<string, unknown>;
      if (s.component.calculationType === PayComponentCalculationType.fixed) {
        totalMonthly = totalMonthly.plus(this.fixedMonthlyAmount(cfg, s.payBasis));
      } else if (s.component.calculationType === PayComponentCalculationType.percentage) {
        const pct = Number(cfg.percentage ?? 0);
        if (Number.isFinite(pct) && pct > 0 && basicMonthly.gt(ZERO)) {
          totalMonthly = totalMonthly.plus(basicMonthly.mul(new Decimal(pct)).div(HUNDRED));
        }
      }
    }

    return {
      annualBasic: basicMonthly.mul(TWELVE).toDecimalPlaces(2),
      annualGross: totalMonthly.mul(TWELVE).toDecimalPlaces(2),
    };
  }

  private fixedMonthlyAmount(cfgRaw: unknown, payBasis: SalaryPayBasis): Decimal {
    const cfg = (cfgRaw ?? {}) as Record<string, unknown>;
    const amt = Number(cfg.amount ?? 0);
    if (!Number.isFinite(amt) || amt <= 0) return ZERO;
    const dec = new Decimal(amt);
    if (payBasis === SalaryPayBasis.daily) return dec.mul(new Decimal(22));
    if (payBasis === SalaryPayBasis.hourly) return dec.mul(new Decimal(176));
    return dec;
  }

  private toNonNegativeDecimal(raw: unknown): Decimal {
    const n = Number(raw ?? 0);
    return Number.isFinite(n) && n > 0 ? new Decimal(n) : ZERO;
  }
}
