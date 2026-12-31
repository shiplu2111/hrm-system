import { Decimal } from '@prisma/client/runtime/library';
import {
  evaluateStructuredSeveranceFormula,
  getDefaultEmploymentTerminationForCountry,
  type SeveranceCalculationResult,
  type StructuredSeveranceFormula,
} from '@hrm/shared-types';

const ZERO = new Decimal(0);
const HUNDRED = new Decimal(100);

export interface FestivalBonusRuleConfig {
  bonusesPerYear?: number;
  bonusMultiplierPerFestival?: number;
  bonusBase?: 'basic' | 'gross';
  /** Bangladesh Labour Rules 2015 Rule 111(5): 12 months continuous service for statutory full bonus. */
  fullEligibilityMonths?: number;
  /** Probation threshold (e.g. 6 months) when pro-rata company policy applies between probation & 1 year. */
  probationMonths?: number;
  prorateBetweenProbationAndFull?: boolean;
}

export interface FestivalBonusCalculationInput {
  basicSalaryMonthly: Decimal | number | string;
  grossSalaryMonthly?: Decimal | number | string;
  completedServiceMonths: number;
  ruleConfig?: FestivalBonusRuleConfig | null;
}

export interface FestivalBonusCalculationResult {
  eligible: boolean;
  bonusBaseAmount: Decimal;
  prorationFactor: Decimal;
  payableAmount: Decimal;
  reason: string;
}

/**
 * Deterministic Festival Bonus calculator aligned with Bangladesh Labour Rules 2015 Rule 111(5)
 * and company-level Rule Resolver overrides.
 */
export function calculateFestivalBonus(
  input: FestivalBonusCalculationInput,
): FestivalBonusCalculationResult {
  const basic = toDecimal(input.basicSalaryMonthly);
  const gross = input.grossSalaryMonthly != null ? toDecimal(input.grossSalaryMonthly) : basic;
  const cfg = input.ruleConfig ?? {};

  const bonusBase: 'basic' | 'gross' = cfg.bonusBase === 'gross' ? 'gross' : 'basic';
  const baseSalary = bonusBase === 'gross' ? gross : basic;
  const multiplier = new Decimal(cfg.bonusMultiplierPerFestival ?? 1);
  const fullMonths = cfg.fullEligibilityMonths ?? 12;
  const probationMonths = cfg.probationMonths ?? 6;
  const prorate = cfg.prorateBetweenProbationAndFull ?? false;
  const serviceMonths = Math.max(0, input.completedServiceMonths);

  if (serviceMonths >= fullMonths) {
    const fullAmount = baseSalary.mul(multiplier).toDecimalPlaces(2);
    return {
      eligible: true,
      bonusBaseAmount: baseSalary.toDecimalPlaces(2),
      prorationFactor: new Decimal(1),
      payableAmount: fullAmount,
      reason: `Full statutory festival bonus (${multiplier.toString()}× ${bonusBase} wage after ${serviceMonths} months service).`,
    };
  }

  if (prorate && serviceMonths >= probationMonths && fullMonths > 0) {
    const factor = new Decimal(serviceMonths).div(new Decimal(fullMonths));
    const proratedAmount = baseSalary.mul(multiplier).mul(factor).toDecimalPlaces(2);
    return {
      eligible: true,
      bonusBaseAmount: baseSalary.toDecimalPlaces(2),
      prorationFactor: factor.toDecimalPlaces(4),
      payableAmount: proratedAmount,
      reason: `Pro-rata festival bonus (${serviceMonths}/${fullMonths} months under company post-probation policy).`,
    };
  }

  return {
    eligible: false,
    bonusBaseAmount: baseSalary.toDecimalPlaces(2),
    prorationFactor: ZERO,
    payableAmount: ZERO,
    reason:
      serviceMonths < probationMonths
        ? `Ineligible during probation (${serviceMonths} < ${probationMonths} months).`
        : `Ineligible under statutory Rule 111(5) threshold (${serviceMonths} < ${fullMonths} months continuous service).`,
  };
}

export interface BangladeshGratuityCalculationInput {
  basicSalaryMonthly: Decimal | number | string;
  serviceYears: number;
  formulaOverride?: StructuredSeveranceFormula | null;
}

/**
 * Computes statutory Bangladesh Gratuity (Bangladesh Labour Act 2006 §2(10), §20, §26, §27):
 * - 30 days' last-drawn Basic wage per completed year up to 10 years
 * - 45 days' Basic wage per completed year above 10 years
 * - Service > 6 months in final year rounds up to 1 completed year
 */
export function calculateBangladeshGratuity(
  input: BangladeshGratuityCalculationInput,
): SeveranceCalculationResult {
  const basicMonthly = toDecimal(input.basicSalaryMonthly).toNumber();
  const defaults = getDefaultEmploymentTerminationForCountry('BGD');
  const formula = input.formulaOverride ?? defaults.severanceFormula;
  const weeklyOrdinaryRate = (basicMonthly * 12) / 52;

  return evaluateStructuredSeveranceFormula(formula, {
    serviceYears: input.serviceYears,
    weeklyOrdinaryRate,
    basicSalaryMonthly: basicMonthly,
  });
}

export interface EarnedLeaveEncashmentInput {
  monthlyWageBase: Decimal | number | string;
  unusedLeaveDays: number;
  daysInMonthBasis?: number;
  leaveLoadingPercent?: number;
}

/**
 * Computes unused Earned Leave encashment on separation or annual cash-out (BLA §117).
 * BD standard: `(Last Monthly Wage ÷ 30) × unusedDays`.
 */
export function calculateEarnedLeaveEncashment(
  input: EarnedLeaveEncashmentInput,
): { dailyRate: Decimal; payableAmount: Decimal } {
  const monthlyWage = toDecimal(input.monthlyWageBase);
  const days = Math.max(0, input.unusedLeaveDays);
  const basis = input.daysInMonthBasis && input.daysInMonthBasis > 0 ? input.daysInMonthBasis : 30;
  const loadingPct = input.leaveLoadingPercent && input.leaveLoadingPercent > 0 ? input.leaveLoadingPercent : 0;

  if (days <= 0 || monthlyWage.lte(ZERO)) {
    return { dailyRate: ZERO, payableAmount: ZERO };
  }

  const dailyRate = monthlyWage.div(new Decimal(basis));
  const multiplier = new Decimal(1).plus(new Decimal(loadingPct).div(HUNDRED));
  const payableAmount = dailyRate.mul(new Decimal(days)).mul(multiplier).toDecimalPlaces(2);

  return {
    dailyRate: dailyRate.toDecimalPlaces(2),
    payableAmount,
  };
}

function toDecimal(value: Decimal | number | string): Decimal {
  try {
    const d = value instanceof Decimal ? value : new Decimal(value);
    return d.isNegative() ? ZERO : d;
  } catch {
    return ZERO;
  }
}
