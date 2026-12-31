import { Injectable, NotFoundException } from '@nestjs/common';
import { PayComponentCalculationType, RuleVersionStatus, type Prisma } from '@prisma/client';
import type {
  CompanyTaxBracketTier,
  PayrollAttendanceOverride,
  PayrollCalculationPreview,
  PayrollSalaryStructureOverride,
  PayrollSimulationAttendance,
  PayrollSimulationResult,
} from '@hrm/shared-types';
import { computePayrollFromStructures, type StatutoryPayrollTaxInput } from './payroll-calculation.core';
import {
  applyAttendanceOverride,
  applySalaryStructureOverrides,
  buildHypotheticalStructureRows,
  computePayrollDelta,
  summarizeAttendance,
} from './payroll-calculation.helpers';
import { PrismaService } from '../database/prisma.service';
import { PayrollContextService } from './payroll-context.service';
import { normalizeTaxBracketTiers, type StatutoryTaxConfigPayload } from './statutory-tax.utils';
import { SuperannuationPayrollService } from './superannuation-payroll.service';
import {
  formatDateOnly,
  isEffectiveOn,
  parseDateOnly,
} from './payroll.utils';

export interface PayrollComputeOptions {
  employeeId: string;
  asOf?: string;
  structureOverrides?: PayrollSalaryStructureOverride[];
  /** Hypothetical component rules; callers must validate the formula first. */
  componentOverrides?: Array<{
    componentId: string;
    calculationType: PayComponentCalculationType;
    formula: Prisma.JsonValue | null;
  }>;
  attendanceOverride?: PayrollAttendanceOverride;
}

@Injectable()
export class PayrollCalculationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly payrollContext: PayrollContextService,
    private readonly superannuationPayroll: SuperannuationPayrollService,
  ) {}

  /**
   * Gross → Deductions → Net preview (PAYROLL_LOGIC.md §6).
   * Supports fixed, percentage, and sandboxed formula components (§5).
   */
  async preview(
    employeeId: string,
    asOf?: string,
  ): Promise<PayrollCalculationPreview> {
    return this.compute({ employeeId, asOf });
  }

  /** What-if mode — no payroll_run writes (PAYROLL_LOGIC.md §8). */
  async simulate(
    options: PayrollComputeOptions,
  ): Promise<PayrollSimulationResult> {
    const baseline = await this.computeDetailed({
      employeeId: options.employeeId,
      asOf: options.asOf,
    });
    const simulated = await this.computeDetailed(options);

    return {
      employeeId: options.employeeId,
      asOfDate: baseline.preview.asOfDate,
      baseline: baseline.preview,
      simulated: simulated.preview,
      delta: computePayrollDelta(baseline.preview, simulated.preview),
      attendance: { baseline: baseline.attendance, simulated: simulated.attendance },
    };
  }

  async compute(
    options: PayrollComputeOptions,
  ): Promise<PayrollCalculationPreview> {
    return (await this.computeDetailed(options)).preview;
  }

  private async computeDetailed(
    options: PayrollComputeOptions,
  ): Promise<{ preview: PayrollCalculationPreview; attendance: PayrollSimulationAttendance | null }> {
    const { employeeId, asOf, structureOverrides } = options;

    const employee = await this.prisma.scoped.employee.findFirst({
      where: { id: employeeId, deletedAt: null },
      select: { id: true, companyId: true },
    });
    if (!employee) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Employee not found',
      });
    }

    const asOfDate = asOf
      ? parseDateOnly(asOf, 'asOf')
      : new Date(formatDateOnly(new Date()) + 'T00:00:00.000Z');

    const structures = await this.prisma.unscoped.salaryStructure.findMany({
      where: { employeeId },
      include: { component: true },
    });

    const effective = structures.filter((row) =>
      isEffectiveOn(row.effectiveFrom, row.effectiveTo, asOfDate),
    );
    const addedComponentIds = (structureOverrides ?? [])
      .filter((o) => o.componentId && !o.salaryStructureId && !o.remove)
      .map((o) => o.componentId as string);
    const addedComponents = addedComponentIds.length
      ? await this.prisma.unscoped.payComponent.findMany({
          where: { id: { in: addedComponentIds }, companyId: employee.companyId },
        })
      : [];
    const hypothetical = buildHypotheticalStructureRows(
      employeeId,
      asOfDate,
      effective,
      addedComponents,
      structureOverrides,
    );

    const active = applySalaryStructureOverrides(
      [...effective, ...hypothetical],
      structureOverrides,
    ).map((row) => {
      const rule = options.componentOverrides?.find((o) => o.componentId === row.componentId);
      return rule
        ? {
            ...row,
            component: {
              ...row.component,
              calculationType: rule.calculationType,
              formula: rule.formula,
            },
          }
        : row;
    });

    const superannuationRates =
      await this.superannuationPayroll.resolveRatesForEmployee(
        employeeId,
        asOfDate,
      );

    const statutoryTax = await this.resolveStatutoryTaxInput(
      employeeId,
      employee.companyId,
      asOfDate,
    );

    let attendance: PayrollSimulationAttendance | null = null;
    const preview = await computePayrollFromStructures({
      employeeId,
      companyId: employee.companyId,
      asOfDate,
      active,
      buildContext: async (opts) => {
        const context = applyAttendanceOverride(
          await this.payrollContext.buildContext(opts),
          options.attendanceOverride,
        );
        attendance = summarizeAttendance(context, opts.period);
        return context;
      },
      superannuationRates,
      statutoryTax,
    });
    return { preview, attendance };
  }

  private async resolveStatutoryTaxInput(
    employeeId: string,
    companyId: string,
    asOfDate: Date,
  ): Promise<StatutoryPayrollTaxInput | null> {
    try {
      const company = await this.prisma.unscoped.company?.findFirst?.({
        where: { id: companyId },
        select: { countryId: true, stateProvinceId: true },
      });
      if (!company) return null;

      const bracketRow =
        (company.stateProvinceId
          ? await this.prisma.unscoped.taxBracket?.findFirst?.({
              where: {
                countryId: company.countryId,
                stateProvinceId: company.stateProvinceId,
                status: RuleVersionStatus.published,
                effectiveFrom: { lte: asOfDate },
                OR: [{ effectiveTo: null }, { effectiveTo: { gte: asOfDate } }],
              },
              orderBy: [{ taxYear: 'desc' }, { effectiveFrom: 'desc' }],
            })
          : null) ??
        (await this.prisma.unscoped.taxBracket?.findFirst?.({
          where: {
            countryId: company.countryId,
            stateProvinceId: null,
            status: RuleVersionStatus.published,
            effectiveFrom: { lte: asOfDate },
            OR: [{ effectiveTo: null }, { effectiveTo: { gte: asOfDate } }],
          },
          orderBy: [{ taxYear: 'desc' }, { effectiveFrom: 'desc' }],
        }));

      if (!bracketRow) return null;

      const json = (bracketRow.bracketJson ?? {}) as Record<string, unknown>;
      const rawRuleCfg =
        json.ruleConfig && typeof json.ruleConfig === 'object'
          ? (json.ruleConfig as StatutoryTaxConfigPayload)
          : null;
      if (!rawRuleCfg?.autoWithholdInPayroll) {
        return null;
      }

      const taxProfile = await this.prisma.unscoped.employeeTaxProfile?.findFirst?.({
        where: { employeeId },
        orderBy: { updatedAt: 'desc' },
      });
      const settings = (taxProfile?.taxSettings ?? {}) as Record<string, unknown>;

      let brackets: CompanyTaxBracketTier[] = normalizeTaxBracketTiers(json.brackets);
      const selectedRegime =
        typeof settings.taxRegime === 'string' && settings.taxRegime.trim()
          ? settings.taxRegime.trim()
          : 'standard';

      if (Array.isArray(json.filingStatuses)) {
        const matched = json.filingStatuses.find((fs: unknown) => {
          if (!fs || typeof fs !== 'object') return false;
          const rec = fs as Record<string, unknown>;
          return rec.statusKey === selectedRegime || rec.label === selectedRegime;
        }) as Record<string, unknown> | undefined;
        if (matched) {
          const fsBrackets = normalizeTaxBracketTiers(matched.brackets);
          if (fsBrackets.length > 0) brackets = fsBrackets;
        }
      }

      const manualEx =
        Number(settings.deductions80COrRetirement ?? 0) +
        Number(settings.housingExemption ?? 0) +
        Number(settings.medicalExemption ?? 0) +
        Number(settings.otherExemptions ?? 0);

      return {
        brackets,
        ruleConfig: rawRuleCfg,
        taxZone: typeof settings.taxZone === 'string' ? settings.taxZone : null,
        hasDisabledDependent: Boolean(settings.hasDisabledDependent),
        declaredEligibleInvestment: Number(
          settings.eligibleInvestments ?? settings.investmentRebateDeclared ?? 0,
        ) || 0,
        declaredManualExemptions: Number.isFinite(manualEx) && manualEx > 0 ? manualEx : 0,
      };
    } catch {
      return null;
    }
  }
}
