import { BadRequestException, Injectable } from '@nestjs/common';
import { AuditAction, Prisma } from '@prisma/client';
import type {
  CompanyOvertimePolicyRecord,
  CompanyOvertimeRuleLayerSummary,
} from '@hrm/shared-types';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../database/prisma.service';
import { CompanyScopeService } from '../organization/company-scope.service';
import { RuleResolverService } from '../rule-resolver/rule-resolver.service';
import type { UpdateOvertimePolicyDto } from './dto/overtime-policy.dto';

const OT_RULE_TYPE = 'ot';

function toDateOnlyString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function parseDateOnly(value?: string | null): Date {
  if (!value) {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  }
  const [y, m, d] = value.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function subtractOneDay(date: Date): Date {
  const copy = new Date(date.getTime());
  copy.setUTCDate(copy.getUTCDate() - 1);
  return copy;
}

@Injectable()
export class OvertimePolicyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly companyScope: CompanyScopeService,
    private readonly ruleResolver: RuleResolverService,
    private readonly auditService: AuditService,
  ) {}

  async get(
    companyId: string,
    asOfParam?: string,
  ): Promise<CompanyOvertimePolicyRecord> {
    await this.companyScope.assertCompanyInTenant(companyId);
    const asOf = parseDateOnly(asOfParam);
    const { resolved, config } =
      await this.ruleResolver.resolveWorkingHoursAndOvertimeForCompany(
        companyId,
        asOf,
      );

    const companyLayer = resolved.layers.find((l) => l.layer === 'company');
    const rawThreshold = resolved.payload?.autoApprovalThresholdHours;
    const autoApprovalThresholdHours =
      typeof rawThreshold === 'number' && !Number.isNaN(rawThreshold)
        ? rawThreshold
        : 2;

    const layers: CompanyOvertimeRuleLayerSummary[] = resolved.layers.map(
      (layer) => ({
        layer: layer.layer,
        applied: layer.applied,
        ruleId: layer.ruleId,
        effectiveFrom: layer.effectiveFrom
          ? toDateOnlyString(layer.effectiveFrom)
          : null,
        effectiveTo: layer.effectiveTo
          ? toDateOnlyString(layer.effectiveTo)
          : null,
        payload: layer.payload,
      }),
    );

    return {
      companyId,
      asOf: toDateOnlyString(asOf),
      hasCompanyOverride: Boolean(companyLayer?.applied),
      effectiveFrom: companyLayer?.effectiveFrom
        ? toDateOnlyString(companyLayer.effectiveFrom)
        : null,
      effectiveTo: companyLayer?.effectiveTo
        ? toDateOnlyString(companyLayer.effectiveTo)
        : null,
      config,
      autoApprovalThresholdHours,
      layers,
    };
  }

  async update(
    companyId: string,
    dto: UpdateOvertimePolicyDto,
    user: AuthenticatedUser,
  ): Promise<CompanyOvertimePolicyRecord> {
    const company = await this.companyScope.assertCompanyInTenant(companyId);
    const effectiveFrom = parseDateOnly(dto.effectiveFrom);
    const effectiveTo = dto.effectiveTo ? parseDateOnly(dto.effectiveTo) : null;

    if (effectiveTo && effectiveTo.getTime() < effectiveFrom.getTime()) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'effectiveTo must be on or after effectiveFrom',
      });
    }

    const { config: baseline } =
      await this.ruleResolver.resolveWorkingHoursAndOvertimeForCompany(
        companyId,
        effectiveFrom,
      );

    const payload: Record<string, unknown> = {
      ...baseline,
      weekdayMultiplier: dto.weekdayMultiplier,
      weekendMultiplier: dto.weekendMultiplier,
      holidayMultiplier: dto.holidayMultiplier,
      nightMultiplier: dto.nightMultiplier,
      nightShiftWindowStart:
        dto.nightShiftWindowStart ?? baseline.nightShiftWindowStart,
      nightShiftWindowEnd:
        dto.nightShiftWindowEnd ?? baseline.nightShiftWindowEnd,
      maxDailyOvertimeHours:
        dto.maxDailyOvertimeHours !== undefined
          ? dto.maxDailyOvertimeHours
          : (baseline.maxDailyOvertimeHours ?? null),
      maxWeeklyOvertimeHours:
        dto.maxWeeklyOvertimeHours !== undefined
          ? dto.maxWeeklyOvertimeHours
          : (baseline.maxWeeklyOvertimeHours ?? null),
      maxMonthlyOvertimeHours:
        dto.maxMonthlyOvertimeHours !== undefined
          ? dto.maxMonthlyOvertimeHours
          : (baseline.maxMonthlyOvertimeHours ?? null),
      actionOnCapBreach: dto.actionOnCapBreach ?? baseline.actionOnCapBreach,
      requireManagerApproval:
        dto.requireManagerApproval ?? baseline.requireManagerApproval ?? true,
      timeOffInLieuAllowed:
        dto.timeOffInLieuAllowed ?? baseline.timeOffInLieuAllowed ?? false,
      autoApprovalThresholdHours: dto.autoApprovalThresholdHours ?? 2,
    };

    const existingForDate = await this.prisma.unscoped.companyRule.findFirst({
      where: {
        tenantId: company.tenantId,
        companyId,
        ruleType: OT_RULE_TYPE,
        effectiveFrom,
      },
    });

    if (existingForDate) {
      const updated = await this.prisma.unscoped.companyRule.update({
        where: { id: existingForDate.id },
        data: {
          payload: payload as Prisma.InputJsonValue,
          effectiveTo,
        },
      });

      await this.auditService.log({
        tenantId: company.tenantId,
        userId: user.id,
        action: AuditAction.update,
        module: 'attendance.overtime_policy',
        recordId: updated.id,
        oldValue: existingForDate.payload as Record<string, unknown>,
        newValue: payload,
      });
    } else {
      // Close any prior open-ended company OT rule before starting the new effective version
      await this.prisma.unscoped.companyRule.updateMany({
        where: {
          tenantId: company.tenantId,
          companyId,
          ruleType: OT_RULE_TYPE,
          effectiveFrom: { lt: effectiveFrom },
          effectiveTo: null,
        },
        data: {
          effectiveTo: subtractOneDay(effectiveFrom),
        },
      });

      const created = await this.prisma.unscoped.companyRule.create({
        data: {
          tenantId: company.tenantId,
          companyId,
          ruleType: OT_RULE_TYPE,
          payload: payload as Prisma.InputJsonValue,
          effectiveFrom,
          effectiveTo,
        },
      });

      await this.auditService.log({
        tenantId: company.tenantId,
        userId: user.id,
        action: AuditAction.create,
        module: 'attendance.overtime_policy',
        recordId: created.id,
        newValue: payload,
      });
    }

    return this.get(companyId, toDateOnlyString(effectiveFrom));
  }

  async resetOverride(
    companyId: string,
    user: AuthenticatedUser,
  ): Promise<CompanyOvertimePolicyRecord> {
    const company = await this.companyScope.assertCompanyInTenant(companyId);

    const existing = await this.prisma.unscoped.companyRule.findMany({
      where: {
        tenantId: company.tenantId,
        companyId,
        ruleType: OT_RULE_TYPE,
      },
      select: { id: true, payload: true },
    });

    if (existing.length > 0) {
      await this.prisma.unscoped.companyRule.deleteMany({
        where: {
          tenantId: company.tenantId,
          companyId,
          ruleType: OT_RULE_TYPE,
        },
      });

      await this.auditService.log({
        tenantId: company.tenantId,
        userId: user.id,
        action: AuditAction.delete,
        module: 'attendance.overtime_policy',
        recordId: existing[0].id,
        oldValue: { deletedRuleIds: existing.map((r) => r.id) },
      });
    }

    return this.get(companyId);
  }
}
