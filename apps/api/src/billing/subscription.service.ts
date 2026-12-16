import { BadRequestException, ForbiddenException, Injectable, Optional } from '@nestjs/common';
import { EmploymentStatus, type Prisma } from '@prisma/client';
import type {
  PaymentGatewayId,
  PlanDefinition,
  PlanFeatureKey,
  SubscriptionPlanTier,
  TenantSubscriptionView,
} from '@hrm/shared-types';
import { PrismaService } from '../database/prisma.service';
import { resolvePlatformRegionalDefaults } from '../platform/settings/regional-defaults.helper';
import { FeatureGateService } from './feature-gate.service';
import {
  hasSeatsFor,
  nextPlanId,
  normalizePlanId,
  PLAN_CATALOG,
  PLAN_LIMIT_APPROACHING_RATIO,
  planDefinition,
  usageLevel,
} from './plan-features.constants';

/** Everyone still on the books holds a seat; terminated and deleted employees do not. */
export const billableEmployeeWhere = (tenantId: string): Prisma.EmployeeWhereInput => ({
  tenantId,
  deletedAt: null,
  employmentStatus: { not: EmploymentStatus.terminated },
});

const planLabel = (planId: SubscriptionPlanTier) =>
  planId.charAt(0).toUpperCase() + planId.slice(1);

@Injectable()
export class SubscriptionService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly featureGate?: FeatureGateService,
  ) {}

  async getSubscription(tenantId: string): Promise<TenantSubscriptionView> {
    if (this.featureGate) {
      const details = await this.featureGate.getEffectivePlanDetails(tenantId);
      const usedEmployees =
        details.limits.find((l) => l.limitKey === 'employees')?.used ?? 0;
      const employeeLimit =
        details.limits.find((l) => l.limitKey === 'employees')?.limit ?? null;

      // Resolve billing currency: Subscription.currency -> Company currency -> Platform default
      const billingCurrency = await this.resolveTenantBillingCurrency(tenantId);

      // Query database for catalog or fallback to PLAN_CATALOG
      let dbPlans: any[] = [];
      try {
        dbPlans = await (this.prisma.unscoped as any).plan?.findMany({
          where: { isActive: true },
          include: { features: true, limits: true, prices: true },
          orderBy: { rank: 'asc' },
        }) ?? [];
      } catch {
        dbPlans = [];
      }

      const currencySet = new Set<string>([billingCurrency]);
      const now = new Date();

      const catalog: PlanDefinition[] =
        dbPlans && dbPlans.length > 0
          ? dbPlans.map((p: any) => {
              const activePrices = (p.prices ?? []).filter(
                (pr: any) => !pr.effectiveTo || new Date(pr.effectiveTo) > now,
              );
              for (const pr of activePrices) {
                if (pr.currency) currencySet.add(String(pr.currency).toUpperCase());
              }
              const pickPrice = (cycle: 'monthly' | 'annual') =>
                activePrices.find(
                  (pr: any) =>
                    pr.billingCycle === cycle &&
                    String(pr.currency).toUpperCase() === billingCurrency,
                ) ??
                activePrices.find((pr: any) => pr.billingCycle === cycle) ??
                null;
              const monthly = pickPrice('monthly');
              const annual = pickPrice('annual');

              return {
                planId: p.code as SubscriptionPlanTier,
                features: p.features
                  .filter((f: any) => f.enabled)
                  .map((f: any) => f.featureKey as PlanFeatureKey),
                limits: Object.fromEntries(p.limits.map((l: any) => [l.limitKey, l.value])),
                monthlyPrice: monthly ? Number(monthly.amount) : null,
                annualPrice: annual ? Number(annual.amount) : null,
                currency: monthly?.currency ?? annual?.currency ?? billingCurrency,
              };
            })
          : [...PLAN_CATALOG];

      // Query for any scheduled downgrade pending on renewal
      let pendingPlanId: string | null = null;
      let pendingPlanCode: string | null = null;
      let pendingPlanName: string | null = null;
      let pendingEffectiveDate: string | null = null;
      let autoPayEnabled = false;
      let autoPayGateway: string | null = null;
      let hasSavedPaymentMethod = false;

      try {
        const sub = await (this.prisma.unscoped as any).subscription?.findFirst({
          where: { tenantId, status: { not: 'cancelled' } },
          include: { pendingPlan: true },
          orderBy: { createdAt: 'desc' },
        });
        if (sub) {
          autoPayEnabled = Boolean(sub.autoPayEnabled);
          autoPayGateway = sub.autoPayGateway ?? null;
          hasSavedPaymentMethod = Boolean(
            sub.paymentMethodTokenEncrypted || sub.paymentMethodId,
          );
          if (sub.pendingPlanId && sub.pendingPlan) {
            pendingPlanId = sub.pendingPlanId;
            pendingPlanCode = sub.pendingPlan.code;
            pendingPlanName = sub.pendingPlan.name;
            pendingEffectiveDate = sub.currentPeriodEnd.toISOString();
          }
        }
      } catch {
        // fallback
      }

      return {
        planId: details.planId,
        status: details.status,
        features: details.features
          .filter((f) => f.enabled)
          .map((f) => f.featureKey as PlanFeatureKey),
        usage: [
          {
            key: 'employees',
            used: usedEmployees,
            limit: employeeLimit,
            level: usageLevel(usedEmployees, employeeLimit),
          },
        ],
        plans: catalog,
        nextPlanId: nextPlanId(details.planId),
        approachingRatio: PLAN_LIMIT_APPROACHING_RATIO,
        pendingPlanId,
        pendingPlanCode,
        pendingPlanName,
        pendingEffectiveDate,
        billingCurrency,
        availableCurrencies: Array.from(currencySet),
        autoPayEnabled,
        autoPayGateway,
        hasSavedPaymentMethod,
      };
    }

    const [tenant, used] = await Promise.all([
      this.prisma.unscoped.tenant.findUniqueOrThrow({
        where: { id: tenantId },
        select: { planId: true, status: true },
      }),
      this.countBillableEmployees(tenantId),
    ]);
    const planId = normalizePlanId(tenant.planId);
    const plan = planDefinition(planId);
    const limit = plan.limits.employees ?? null;

    return {
      planId,
      status: tenant.status,
      features: plan.features,
      usage: [{ key: 'employees', used, limit, level: usageLevel(used, limit) }],
      plans: [...PLAN_CATALOG],
      nextPlanId: nextPlanId(planId),
      approachingRatio: PLAN_LIMIT_APPROACHING_RATIO,
    };
  }

  /** Enforces the plan's employee cap (BILLING_SUBSCRIPTION.md §3) before `additional` employees take a seat. */
  async assertEmployeeSeats(tenantId: string, additional = 1): Promise<void> {
    if (this.featureGate) {
      return this.featureGate.assertWithinLimit(tenantId, 'employees', additional);
    }

    if (additional <= 0) return;
    const tenant = await this.prisma.unscoped.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      select: { planId: true },
    });
    const planId = normalizePlanId(tenant.planId);
    const limit = planDefinition(planId).limits.employees ?? null;
    if (limit === null) return;

    const used = await this.countBillableEmployees(tenantId);
    if (hasSeatsFor(used, limit, additional)) return;

    throw new ForbiddenException({
      code: 'PLAN_EMPLOYEE_LIMIT_REACHED',
      message: `Your ${planLabel(planId)} plan includes up to ${limit} employees and ${used} are in use. Upgrade your plan to add more.`,
    });
  }

  countBillableEmployees(tenantId: string): Promise<number> {
    return this.prisma.unscoped.employee.count({ where: billableEmployeeWhere(tenantId) });
  }

  async resolveTenantBillingCurrency(tenantId: string): Promise<string> {
    const sub = await (this.prisma.unscoped as any).subscription?.findFirst({
      where: { tenantId, status: { not: 'cancelled' } },
      select: { currency: true },
      orderBy: { createdAt: 'desc' },
    });
    if (sub?.currency) {
      return String(sub.currency).toUpperCase();
    }

    const company = await (this.prisma.unscoped as any).company?.findFirst({
      where: { tenantId },
      select: {
        payrollBaseCurrency: true,
        country: { select: { currency: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
    const companyCurrency =
      company?.payrollBaseCurrency || company?.country?.currency;
    if (companyCurrency) {
      return String(companyCurrency).toUpperCase();
    }

    const defaults = await resolvePlatformRegionalDefaults(this.prisma);
    return defaults.defaultCurrencyCode;
  }

  async updateBillingCurrency(
    tenantId: string,
    currency: string,
  ): Promise<{ billingCurrency: string }> {
    const normalized = currency.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(normalized)) {
      throw new BadRequestException('Billing currency must be a 3-letter ISO code');
    }

    const sub = await (this.prisma.unscoped as any).subscription?.findFirst({
      where: { tenantId, status: { not: 'cancelled' } },
      orderBy: { createdAt: 'desc' },
    });

    if (sub) {
      await (this.prisma.unscoped as any).subscription.update({
        where: { id: sub.id },
        data: { currency: normalized },
      });
    }

    return { billingCurrency: normalized };
  }

  async updateAutoPayPreference(
    tenantId: string,
    input: { enabled: boolean; gateway?: PaymentGatewayId | null },
  ): Promise<{
    autoPayEnabled: boolean;
    autoPayGateway: string | null;
    hasSavedPaymentMethod: boolean;
  }> {
    const sub = await (this.prisma.unscoped as any).subscription?.findFirst({
      where: { tenantId, status: { not: 'cancelled' } },
      orderBy: { createdAt: 'desc' },
    });
    if (!sub) {
      throw new BadRequestException('No active subscription found for this tenant.');
    }

    const nextGateway = input.enabled
      ? (input.gateway ?? sub.autoPayGateway ?? null)
      : null;

    const updated = await (this.prisma.unscoped as any).subscription.update({
      where: { id: sub.id },
      data: {
        autoPayEnabled: Boolean(input.enabled),
        autoPayGateway: nextGateway,
      },
    });

    return {
      autoPayEnabled: Boolean(updated.autoPayEnabled),
      autoPayGateway: updated.autoPayGateway ?? null,
      hasSavedPaymentMethod: Boolean(
        updated.paymentMethodTokenEncrypted || updated.paymentMethodId,
      ),
    };
  }
}
