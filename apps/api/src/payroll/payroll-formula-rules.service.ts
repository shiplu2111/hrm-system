import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type PayrollRule } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import {
  PAY_FORMULA_REF_PATHS,
  type EvaluatePayrollFormulaResult,
  type PayFormulaRule,
  type PayrollFormulaRuleCategory,
  type PayrollFormulaRuleRecord,
  type PayrollFormulaRulesListResponse,
  type PayrollFormulaRuleStatus,
} from '@hrm/shared-types';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../database/prisma.service';
import { CompanyScopeService } from '../organization/company-scope.service';
import type {
  CreatePayrollFormulaRuleDto,
  EvaluatePayrollFormulaDto,
  UpdatePayrollFormulaRuleDto,
} from './dto/payroll-formula-rules.dto';
import { buildPayFormulaRuleFromText } from './formula/formula-expression-parser';
import { evaluatePayFormulaRule, type PayrollFormulaContext } from './formula/formula-interpreter';
import { PayFormulaValidationError } from './formula/formula-validator';
import { formatDateOnly, parseDateOnly } from './payroll.utils';

export const FORMULA_RULE_KIND = 'formula';

interface StoredFormulaRuleJson {
  kind: typeof FORMULA_RULE_KIND;
  name: string;
  category: PayrollFormulaRuleCategory;
  version: string;
  status: PayrollFormulaRuleStatus;
  conditionText: string;
  actionText: string;
  elseText: string | null;
  formulaAst: PayFormulaRule;
  authorName: string;
}

@Injectable()
export class PayrollFormulaRulesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly companyScope: CompanyScopeService,
    private readonly auditService: AuditService,
  ) {}

  async list(companyId: string): Promise<PayrollFormulaRulesListResponse> {
    const companyMeta = await this.getCompanyMeta(companyId);

    const rows = await this.prisma.unscoped.payrollRule.findMany({
      where: {
        OR: [{ companyId }, { companyId: null, countryId: companyMeta.countryId }],
        ruleJson: { path: ['kind'], equals: FORMULA_RULE_KIND },
      },
      include: {
        country: { select: { name: true, isoCode: true } },
      },
      orderBy: [{ companyId: { sort: 'desc', nulls: 'last' } }, { effectiveFrom: 'desc' }, { createdAt: 'desc' }],
    });

    return {
      rules: rows.map((row) => this.toRecord(row)),
      defaultCurrency: companyMeta.defaultCurrency,
      companyCountryIso: companyMeta.countryIsoCode,
      variables: PAY_FORMULA_REF_PATHS,
    };
  }

  async create(
    companyId: string,
    dto: CreatePayrollFormulaRuleDto,
    user: AuthenticatedUser,
  ): Promise<PayrollFormulaRuleRecord> {
    const companyMeta = await this.getCompanyMeta(companyId);
    const name = dto.name.trim();
    if (!name) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Rule name is required' });
    }

    const effectiveFrom = parseDateOnly(dto.effectiveFrom, 'effectiveFrom');
    const effectiveTo = dto.effectiveTo ? parseDateOnly(dto.effectiveTo, 'effectiveTo') : null;
    if (effectiveTo && effectiveTo < effectiveFrom) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'effectiveTo must be on or after effectiveFrom',
      });
    }

    const duplicate = await this.prisma.unscoped.payrollRule.findFirst({
      where: {
        companyId,
        ruleJson: { path: ['kind'], equals: FORMULA_RULE_KIND },
      },
    });
    if (duplicate) {
      const existingRows = await this.prisma.unscoped.payrollRule.findMany({
        where: {
          companyId,
          ruleJson: { path: ['kind'], equals: FORMULA_RULE_KIND },
        },
      });
      if (
        existingRows.some((r) => {
          const json = r.ruleJson as Partial<StoredFormulaRuleJson>;
          return (
            json.name?.toLowerCase() === name.toLowerCase() &&
            formatDateOnly(r.effectiveFrom) === formatDateOnly(effectiveFrom)
          );
        })
      ) {
        throw new ConflictException({
          code: 'CONFLICT',
          message: `A payroll formula rule named "${name}" already exists for ${formatDateOnly(effectiveFrom)}`,
        });
      }
    }

    const formulaAst = this.compileOrThrow({
      conditionText: dto.conditionText,
      actionText: dto.actionText,
      elseText: dto.elseText,
    });

    const ruleJson: StoredFormulaRuleJson = {
      kind: FORMULA_RULE_KIND,
      name,
      category: dto.category,
      version: 'v1.0',
      status: dto.status ?? 'active',
      conditionText: (dto.conditionText ?? '').trim(),
      actionText: dto.actionText.trim(),
      elseText: dto.elseText?.trim() || null,
      formulaAst,
      authorName: user.email || 'Admin',
    };

    const row = await this.prisma.unscoped.$transaction(async (tx) => {
      const created = await tx.payrollRule.create({
        data: {
          companyId,
          countryId: null,
          ruleJson: ruleJson as unknown as Prisma.InputJsonValue,
          effectiveFrom,
          effectiveTo,
        },
        include: { country: { select: { name: true, isoCode: true } } },
      });

      await this.auditService.log(
        {
          tenantId: companyMeta.tenantId,
          userId: user.id,
          action: 'create',
          module: 'payroll',
          recordId: created.id,
          newValue: this.toRecord(created) as unknown as Record<string, unknown>,
        },
        tx,
      );

      return created;
    });

    return this.toRecord(row);
  }

  async update(
    companyId: string,
    ruleId: string,
    dto: UpdatePayrollFormulaRuleDto,
    user: AuthenticatedUser,
  ): Promise<PayrollFormulaRuleRecord> {
    const companyMeta = await this.getCompanyMeta(companyId);
    const existing = await this.findRuleForCompanyOrThrow(companyId, companyMeta.countryId, ruleId);

    if (!existing.companyId) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Country-level rules are inherited read-only. Create a company rule override instead.',
      });
    }

    const oldJson = (existing.ruleJson ?? {}) as unknown as Partial<StoredFormulaRuleJson>;
    const nextCondition = dto.conditionText !== undefined ? dto.conditionText.trim() : oldJson.conditionText ?? '';
    const nextAction = dto.actionText !== undefined ? dto.actionText.trim() : oldJson.actionText ?? '';
    const nextElse =
      dto.elseText === undefined
        ? oldJson.elseText ?? null
        : dto.elseText
          ? dto.elseText.trim()
          : null;

    const formulaAst = this.compileOrThrow({
      conditionText: nextCondition,
      actionText: nextAction,
      elseText: nextElse,
    });

    const effectiveFrom =
      dto.effectiveFrom !== undefined
        ? parseDateOnly(dto.effectiveFrom, 'effectiveFrom')
        : existing.effectiveFrom;
    const effectiveTo =
      dto.effectiveTo === undefined
        ? existing.effectiveTo
        : dto.effectiveTo
          ? parseDateOnly(dto.effectiveTo, 'effectiveTo')
          : null;

    if (effectiveTo && effectiveTo < effectiveFrom) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'effectiveTo must be on or after effectiveFrom',
      });
    }

    const nextVersion = this.bumpVersion(oldJson.version);
    const nextJson: StoredFormulaRuleJson = {
      kind: FORMULA_RULE_KIND,
      name: dto.name !== undefined ? dto.name.trim() : oldJson.name ?? 'Formula rule',
      category: dto.category ?? oldJson.category ?? 'Overtime',
      version: nextVersion,
      status: dto.status ?? oldJson.status ?? 'active',
      conditionText: nextCondition,
      actionText: nextAction,
      elseText: nextElse,
      formulaAst,
      authorName: user.email || oldJson.authorName || 'Admin',
    };

    const row = await this.prisma.unscoped.$transaction(async (tx) => {
      const updated = await tx.payrollRule.update({
        where: { id: ruleId },
        data: {
          ruleJson: nextJson as unknown as Prisma.InputJsonValue,
          effectiveFrom,
          effectiveTo,
        },
        include: { country: { select: { name: true, isoCode: true } } },
      });

      await this.auditService.log(
        {
          tenantId: companyMeta.tenantId,
          userId: user.id,
          action: 'update',
          module: 'payroll',
          recordId: updated.id,
          oldValue: this.toRecord(existing) as unknown as Record<string, unknown>,
          newValue: this.toRecord(updated) as unknown as Record<string, unknown>,
        },
        tx,
      );

      return updated;
    });

    return this.toRecord(row);
  }

  async remove(
    companyId: string,
    ruleId: string,
    user: AuthenticatedUser,
  ): Promise<{ deleted: true; id: string }> {
    const companyMeta = await this.getCompanyMeta(companyId);
    const existing = await this.findRuleForCompanyOrThrow(companyId, companyMeta.countryId, ruleId);

    if (!existing.companyId) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Country-level rules cannot be deleted from a company workspace.',
      });
    }

    await this.prisma.unscoped.$transaction(async (tx) => {
      await tx.payrollRule.delete({ where: { id: ruleId } });
      await this.auditService.log(
        {
          tenantId: companyMeta.tenantId,
          userId: user.id,
          action: 'delete',
          module: 'payroll',
          recordId: ruleId,
          oldValue: this.toRecord(existing) as unknown as Record<string, unknown>,
        },
        tx,
      );
    });

    return { deleted: true, id: ruleId };
  }

  async evaluate(
    companyId: string,
    dto: EvaluatePayrollFormulaDto,
  ): Promise<EvaluatePayrollFormulaResult> {
    const companyMeta = await this.getCompanyMeta(companyId);
    const formulaAst = this.compileOrThrow({
      conditionText: dto.conditionText,
      actionText: dto.actionText,
      elseText: dto.elseText,
    });

    const inp = dto.inputs ?? {};
    const basicSalary = new Decimal(inp.basicSalary ?? 0);
    const workingDays = new Decimal(inp.workingDaysInPeriod ?? 22);
    const standardHours = new Decimal(inp.standardHours ?? 8);
    const fallbackHourly =
      inp.hourlyRate !== undefined
        ? new Decimal(inp.hourlyRate)
        : workingDays.gt(0) && standardHours.gt(0)
          ? basicSalary.div(workingDays).div(standardHours)
          : new Decimal(0);

    const context: PayrollFormulaContext = {
      employee: {
        worked_hours: new Decimal(inp.workedHours ?? 0),
        days_worked: new Decimal(inp.daysWorked ?? 0),
        hourly_rate: fallbackHourly,
      },
      shift: {
        standard_hours: standardHours,
        ot_multiplier: new Decimal(inp.otMultiplier ?? 1.5),
      },
      attendance: {
        status: inp.attendanceStatus ?? 'present',
        unpaid_days: new Decimal(inp.unpaidDays ?? 0),
      },
      payroll: {
        basic_salary: basicSalary,
        gross_earnings: new Decimal(inp.grossEarnings ?? basicSalary.toNumber()),
        working_days_in_period: workingDays,
      },
      loan: {
        installment_amount: new Decimal(inp.installmentAmount ?? 0),
        remaining_balance: new Decimal(inp.remainingBalance ?? 0),
        active_count: new Decimal(inp.activeCount ?? 0),
      },
    };

    const result = evaluatePayFormulaRule(formulaAst, context);
    return {
      conditionMet: result.conditionMet,
      branch: result.branch,
      amount: result.amount.toFixed(2),
      currency: companyMeta.defaultCurrency,
      formulaAst,
    };
  }

  private compileOrThrow(input: {
    conditionText?: string | null;
    actionText: string;
    elseText?: string | null;
  }): PayFormulaRule {
    try {
      return buildPayFormulaRuleFromText(input);
    } catch (err) {
      if (err instanceof PayFormulaValidationError) {
        throw new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: err.message,
        });
      }
      throw err;
    }
  }

  private bumpVersion(current?: string): string {
    const match = (current ?? 'v1.0').match(/^v?(\d+)\.(\d+)$/);
    if (!match) return 'v1.1';
    const major = Number(match[1]);
    const minor = Number(match[2]) + 1;
    return `v${major}.${minor}`;
  }

  private async getCompanyMeta(companyId: string) {
    const scoped = await this.companyScope.assertCompanyInTenant(companyId);
    const company = await this.prisma.unscoped.company.findFirst({
      where: { id: companyId, tenantId: scoped.tenantId },
      select: {
        id: true,
        tenantId: true,
        countryId: true,
        payrollBaseCurrency: true,
        country: { select: { currency: true, isoCode: true } },
      },
    });
    if (!company) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Company not found' });
    }
    return {
      tenantId: company.tenantId,
      countryId: company.countryId,
      countryIsoCode: company.country?.isoCode ?? null,
      defaultCurrency: company.payrollBaseCurrency ?? company.country?.currency ?? 'USD',
    };
  }

  private async findRuleForCompanyOrThrow(
    companyId: string,
    countryId: string,
    ruleId: string,
  ) {
    const row = await this.prisma.unscoped.payrollRule.findFirst({
      where: {
        id: ruleId,
        OR: [{ companyId }, { companyId: null, countryId }],
        ruleJson: { path: ['kind'], equals: FORMULA_RULE_KIND },
      },
      include: { country: { select: { name: true, isoCode: true } } },
    });
    if (!row) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Payroll formula rule not found' });
    }
    return row;
  }

  private toRecord(
    row: PayrollRule & { country?: { name: string; isoCode: string } | null },
  ): PayrollFormulaRuleRecord {
    const json = (row.ruleJson ?? {}) as Partial<StoredFormulaRuleJson>;
    return {
      id: row.id,
      scope: row.companyId ? 'company' : 'country',
      companyId: row.companyId,
      countryId: row.countryId,
      countryName: row.country?.name ?? null,
      countryIsoCode: row.country?.isoCode ?? null,
      name: json.name ?? 'Formula rule',
      category: json.category ?? 'Overtime',
      version: json.version ?? 'v1.0',
      conditionText: json.conditionText ?? '',
      actionText: json.actionText ?? '',
      elseText: json.elseText ?? null,
      formulaAst: json.formulaAst ?? { version: 1, then: { lit: 0 } },
      effectiveFrom: formatDateOnly(row.effectiveFrom),
      effectiveTo: row.effectiveTo ? formatDateOnly(row.effectiveTo) : null,
      status: json.status ?? 'active',
      authorName: json.authorName ?? 'System',
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
