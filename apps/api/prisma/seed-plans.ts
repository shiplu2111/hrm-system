import { PrismaClient } from '@prisma/client';

export interface PlanSeedDefinition {
  id: string;
  code: string;
  name: string;
  description: string;
  rank: number;
  isActive?: boolean;
  features: Record<string, boolean>;
  limits: Record<string, number | null>;
  prices: Array<{
    currency: string;
    billingCycle: 'monthly' | 'annual';
    amount: number;
    perSeatAmount?: number | null;
  }>;
}

export const SEED_PLANS: PlanSeedDefinition[] = [
  {
    id: '10000000-0000-4000-8000-000000000701',
    code: 'free',
    name: 'Free',
    description: 'Legacy sandbox tier (10 employees, core HR only). Public signups use the 90-day Early Access Pilot.',
    rank: 0,
    isActive: false,
    features: {
      core_hr: true,
      attendance: false,
      leave: false,
      basic_payroll: false,
      roster: false,
      timesheets: false,
      advanced_reports: false,
      api_access: false,
      sso: false,
      custom_payroll_rules: false,
      advanced_workflow: false,
      custom_domains: false,
      white_label: false,
    },
    limits: {
      employees: 10,
      storage_gb: 1,
      api_calls: 0,
      companies: 1,
    },
    prices: [
      { currency: 'USD', billingCycle: 'monthly', amount: 0, perSeatAmount: 0 },
      { currency: 'USD', billingCycle: 'annual', amount: 0, perSeatAmount: 0 },
      { currency: 'AUD', billingCycle: 'monthly', amount: 0, perSeatAmount: 0 },
      { currency: 'AUD', billingCycle: 'annual', amount: 0, perSeatAmount: 0 },
      { currency: 'EUR', billingCycle: 'monthly', amount: 0, perSeatAmount: 0 },
      { currency: 'EUR', billingCycle: 'annual', amount: 0, perSeatAmount: 0 },
      { currency: 'GBP', billingCycle: 'monthly', amount: 0, perSeatAmount: 0 },
      { currency: 'GBP', billingCycle: 'annual', amount: 0, perSeatAmount: 0 },
      { currency: 'BDT', billingCycle: 'monthly', amount: 0, perSeatAmount: 0 },
      { currency: 'BDT', billingCycle: 'annual', amount: 0, perSeatAmount: 0 },
    ],
  },
  {
    id: '10000000-0000-4000-8000-000000000702',
    code: 'starter',
    name: 'Starter',
    description: 'For small companies (up to 50 staff): Core HR, Offline & Geofence Attendance, Leave Policies & Basic Payroll.',
    rank: 1,
    isActive: true,
    features: {
      core_hr: true,
      attendance: true,
      leave: true,
      basic_payroll: true,
      roster: false,
      timesheets: false,
      advanced_reports: false,
      api_access: false,
      sso: false,
      custom_payroll_rules: false,
      advanced_workflow: false,
      custom_domains: false,
      white_label: false,
    },
    limits: {
      employees: 50,
      storage_gb: 10,
      api_calls: 0,
      companies: 1,
    },
    prices: [
      { currency: 'USD', billingCycle: 'monthly', amount: 29.0, perSeatAmount: 1.5 },
      { currency: 'USD', billingCycle: 'annual', amount: 290.0, perSeatAmount: 15.0 },
      { currency: 'AUD', billingCycle: 'monthly', amount: 45.0, perSeatAmount: 2.0 },
      { currency: 'AUD', billingCycle: 'annual', amount: 450.0, perSeatAmount: 20.0 },
      { currency: 'EUR', billingCycle: 'monthly', amount: 27.0, perSeatAmount: 1.4 },
      { currency: 'EUR', billingCycle: 'annual', amount: 270.0, perSeatAmount: 14.0 },
      { currency: 'GBP', billingCycle: 'monthly', amount: 23.0, perSeatAmount: 1.2 },
      { currency: 'GBP', billingCycle: 'annual', amount: 230.0, perSeatAmount: 12.0 },
      { currency: 'BDT', billingCycle: 'monthly', amount: 2990.0, perSeatAmount: 120.0 },
      { currency: 'BDT', billingCycle: 'annual', amount: 29900.0, perSeatAmount: 1200.0 },
    ],
  },
  {
    id: '10000000-0000-4000-8000-000000000703',
    code: 'business',
    name: 'Business',
    description: 'For growing companies (up to 250 staff): Payroll Simulator, Shift Roster, Timesheets, Custom Domains & Priority Support.',
    rank: 2,
    isActive: true,
    features: {
      core_hr: true,
      attendance: true,
      leave: true,
      basic_payroll: true,
      roster: true,
      timesheets: true,
      advanced_reports: true,
      api_access: false,
      sso: false,
      custom_payroll_rules: false,
      advanced_workflow: false,
      custom_domains: true,
      white_label: false,
    },
    limits: {
      employees: 250,
      storage_gb: 50,
      api_calls: 5000,
      companies: 3,
    },
    prices: [
      { currency: 'USD', billingCycle: 'monthly', amount: 89.0, perSeatAmount: 2.5 },
      { currency: 'USD', billingCycle: 'annual', amount: 890.0, perSeatAmount: 25.0 },
      { currency: 'AUD', billingCycle: 'monthly', amount: 135.0, perSeatAmount: 3.8 },
      { currency: 'AUD', billingCycle: 'annual', amount: 1350.0, perSeatAmount: 38.0 },
      { currency: 'EUR', billingCycle: 'monthly', amount: 82.0, perSeatAmount: 2.3 },
      { currency: 'EUR', billingCycle: 'annual', amount: 820.0, perSeatAmount: 23.0 },
      { currency: 'GBP', billingCycle: 'monthly', amount: 70.0, perSeatAmount: 2.0 },
      { currency: 'GBP', billingCycle: 'annual', amount: 700.0, perSeatAmount: 20.0 },
      { currency: 'BDT', billingCycle: 'monthly', amount: 8990.0, perSeatAmount: 180.0 },
      { currency: 'BDT', billingCycle: 'annual', amount: 89900.0, perSeatAmount: 1800.0 },
    ],
  },
  {
    id: '10000000-0000-4000-8000-000000000704',
    code: 'enterprise',
    name: 'Enterprise',
    description: 'For large organizations: Unlimited Scale, Custom Payroll Rules, REST API, SSO, Workflows & White-Label.',
    rank: 3,
    isActive: true,
    features: {
      core_hr: true,
      attendance: true,
      leave: true,
      basic_payroll: true,
      roster: true,
      timesheets: true,
      advanced_reports: true,
      api_access: true,
      sso: true,
      custom_payroll_rules: true,
      advanced_workflow: true,
      custom_domains: true,
      white_label: true,
    },
    limits: {
      employees: null, // Unlimited
      storage_gb: null, // Unlimited
      api_calls: null, // Unlimited
      companies: null, // Unlimited
    },
    prices: [
      { currency: 'USD', billingCycle: 'monthly', amount: 299.0, perSeatAmount: 3.5 },
      { currency: 'USD', billingCycle: 'annual', amount: 2990.0, perSeatAmount: 35.0 },
      { currency: 'AUD', billingCycle: 'monthly', amount: 450.0, perSeatAmount: 5.2 },
      { currency: 'AUD', billingCycle: 'annual', amount: 4500.0, perSeatAmount: 52.0 },
      { currency: 'EUR', billingCycle: 'monthly', amount: 275.0, perSeatAmount: 3.2 },
      { currency: 'EUR', billingCycle: 'annual', amount: 2750.0, perSeatAmount: 32.0 },
      { currency: 'GBP', billingCycle: 'monthly', amount: 235.0, perSeatAmount: 2.8 },
      { currency: 'GBP', billingCycle: 'annual', amount: 2350.0, perSeatAmount: 28.0 },
      { currency: 'BDT', billingCycle: 'monthly', amount: 29990.0, perSeatAmount: 250.0 },
      { currency: 'BDT', billingCycle: 'annual', amount: 299900.0, perSeatAmount: 2500.0 },
    ],
  },
  {
    id: '10000000-0000-4000-8000-000000000705',
    code: 'custom',
    name: 'Custom',
    description: 'Tailored contracts for high-volume factories, multi-group conglomerates, custom ERP/biometric links & dedicated SLA.',
    rank: 4,
    isActive: true,
    features: {
      core_hr: true,
      attendance: true,
      leave: true,
      basic_payroll: true,
      roster: true,
      timesheets: true,
      advanced_reports: true,
      api_access: true,
      sso: true,
      custom_payroll_rules: true,
      advanced_workflow: true,
      custom_domains: true,
      white_label: true,
    },
    limits: {
      employees: null,
      storage_gb: null,
      api_calls: null,
      companies: null,
    },
    prices: [],
  },
];

export async function seedPlans(prisma: PrismaClient): Promise<void> {
  const effectiveFrom = new Date('2026-01-01T00:00:00Z');

  for (const planDef of SEED_PLANS) {
    // 1. Upsert Plan
    const plan = await prisma.plan.upsert({
      where: { code: planDef.code },
      create: {
        id: planDef.id,
        code: planDef.code,
        name: planDef.name,
        description: planDef.description,
        rank: planDef.rank,
        isActive: planDef.isActive ?? true,
        isCustom: false,
      },
      update: {
        name: planDef.name,
        description: planDef.description,
        rank: planDef.rank,
        isActive: planDef.isActive ?? true,
      },
    });

    // 2. Upsert Features
    for (const [featureKey, enabled] of Object.entries(planDef.features)) {
      await prisma.planFeature.upsert({
        where: {
          planId_featureKey: {
            planId: plan.id,
            featureKey,
          },
        },
        create: {
          planId: plan.id,
          featureKey,
          enabled,
        },
        update: {
          enabled,
        },
      });
    }

    // 3. Upsert Limits
    for (const [limitKey, value] of Object.entries(planDef.limits)) {
      await prisma.planLimit.upsert({
        where: {
          planId_limitKey: {
            planId: plan.id,
            limitKey,
          },
        },
        create: {
          planId: plan.id,
          limitKey,
          value,
        },
        update: {
          value,
        },
      });
    }

    // 4. Upsert Prices (per currency, per billing cycle, effective-dated)
    for (const price of planDef.prices) {
      // Find existing price matching plan, currency, billingCycle and active range
      const existing = await prisma.planPrice.findFirst({
        where: {
          planId: plan.id,
          currency: price.currency,
          billingCycle: price.billingCycle,
          effectiveFrom,
        },
      });

      if (existing) {
        await prisma.planPrice.update({
          where: { id: existing.id },
          data: {
            amount: price.amount,
            perSeatAmount: price.perSeatAmount,
            effectiveTo: null,
          },
        });
      } else {
        await prisma.planPrice.create({
          data: {
            planId: plan.id,
            currency: price.currency,
            billingCycle: price.billingCycle,
            amount: price.amount,
            perSeatAmount: price.perSeatAmount,
            effectiveFrom,
            effectiveTo: null,
          },
        });
      }
    }
  }

  console.log('✅ Seeded subscription plans (Free [internal], Starter, Business, Enterprise, Custom) with features, limits, and prices.');
}

if (require.main === module) {
  const prisma = new PrismaClient();
  seedPlans(prisma)
    .catch((err) => {
      console.error('Failed to seed plans:', err);
      process.exit(1);
    })
    .finally(() => prisma.$disconnect());
}
