import { Decimal } from '@prisma/client/runtime/library';
import type { CompanyTaxBracketTier } from '@hrm/shared-types';

const ZERO = new Decimal(0);
const TWELVE = new Decimal(12);
const HUNDRED = new Decimal(100);

export interface StatutorySalaryExemptionRule {
  mode: 'min_fraction_or_cap';
  /** Prefer exact integer divisor (e.g. 3 for exact 1/3rd under BD Income Tax Act 2023). */
  divisor?: number;
  fraction?: number;
  capAmount: number;
}

export interface StatutoryInvestmentRebateRule {
  eligibleInvestmentRatePct: number;
  taxableIncomeRatePct: number;
  maxCap: number;
  eligibleIncludesEmployeePf?: boolean;
  eligibleIncludesEmployerPf?: boolean;
}

export interface StatutoryMinimumTaxRule {
  defaultZone?: string;
  byZone: Record<string, number>;
}

export interface StatutoryTaxConfigPayload {
  salaryExemption?: StatutorySalaryExemptionRule | null;
  includeEmployerSocialSecurityInTaxableSalary?: boolean;
  investmentRebate?: StatutoryInvestmentRebateRule | null;
  minimumTax?: StatutoryMinimumTaxRule | null;
  disabledDependentThresholdAddition?: number | null;
  autoWithholdInPayroll?: boolean;
}

export interface StatutoryAnnualTaxInput {
  annualGrossCashSalary: Decimal | number | string;
  annualEmployeePf?: Decimal | number | string;
  annualEmployerPf?: Decimal | number | string;
  declaredEligibleInvestment?: Decimal | number | string;
  declaredManualExemptions?: Decimal | number | string;
  taxZone?: string | null;
  hasDisabledDependent?: boolean;
  brackets: CompanyTaxBracketTier[];
  ruleConfig?: StatutoryTaxConfigPayload | null;
}

export interface StatutoryAnnualTaxResult {
  annualGrossCash: Decimal;
  employerPfAddition: Decimal;
  totalSalaryIncome: Decimal;
  statutorySalaryExemption: Decimal;
  declaredExemptions: Decimal;
  totalExemptions: Decimal;
  taxableIncome: Decimal;
  grossTax: Decimal;
  eligibleInvestment: Decimal;
  investmentRebate: Decimal;
  minimumTaxApplied: Decimal;
  annualNetTax: Decimal;
  monthlyWithholding: Decimal;
}

/** Normalizes both `{ min, max, rate }` (decimal or pct) and `{ from, to, rate, fixedAmount }` shapes. */
export function normalizeTaxBracketTiers(rawBrackets: unknown): CompanyTaxBracketTier[] {
  if (!Array.isArray(rawBrackets)) return [];

  const rows: CompanyTaxBracketTier[] = [];
  for (const item of rawBrackets) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const from = Number(rec.from ?? rec.min ?? 0);
    const toRaw = rec.to ?? rec.max ?? null;
    const to = toRaw === null || toRaw === undefined || toRaw === '' ? null : Number(toRaw);
    const rateRaw =
      rec.rate !== undefined && rec.rate !== null
        ? Number(rec.rate)
        : Number(rec.ratePercent ?? 0);
    const ratePercent =
      rec.rate !== undefined && rec.rate !== null && rateRaw > 0 && rateRaw <= 1
        ? Number((rateRaw * 100).toFixed(4))
        : rateRaw;
    const fixedAmount = Number(rec.fixedAmount ?? 0);

    if (!Number.isFinite(from) || !Number.isFinite(ratePercent)) continue;
    rows.push({
      from,
      to: to !== null && Number.isFinite(to) ? to : null,
      ratePercent,
      fixedAmount: Number.isFinite(fixedAmount) ? fixedAmount : 0,
    });
  }

  return rows.sort((a, b) => a.from - b.from);
}

/** Deterministic progressive income tax calculator in fixed Decimal precision. */
export function calculateProgressiveAnnualTax(
  taxableAnnualIncome: Decimal,
  tiers: CompanyTaxBracketTier[],
): Decimal {
  if (taxableAnnualIncome.lte(ZERO) || tiers.length === 0) {
    return ZERO;
  }

  let totalTax = ZERO;
  for (const tier of tiers) {
    const lower = new Decimal(tier.from);
    if (taxableAnnualIncome.lte(lower)) continue;
    const upper =
      tier.to === null ? taxableAnnualIncome : Decimal.min(taxableAnnualIncome, new Decimal(tier.to));
    const slice = upper.minus(lower);
    if (slice.lte(ZERO)) continue;
    const rate = new Decimal(tier.ratePercent).div(HUNDRED);
    totalTax = totalTax.plus(slice.mul(rate));
  }

  return totalTax.toDecimalPlaces(2);
}

/**
 * Shifts all upper bracket bounds upward when a statutory personal exemption bonus applies
 * (e.g. BD NBR +50,000 BDT zero-tax threshold extension for parents/legal guardians of a disabled person).
 */
export function applyThresholdAdditionToBrackets(
  tiers: CompanyTaxBracketTier[],
  addition: number,
): CompanyTaxBracketTier[] {
  if (!Number.isFinite(addition) || addition <= 0 || tiers.length === 0) {
    return tiers;
  }

  const sorted = [...tiers].sort((a, b) => a.from - b.from);
  return sorted.map((tier, idx) => ({
    ...tier,
    from: idx === 0 ? tier.from : tier.from + addition,
    to: tier.to === null ? null : tier.to + addition,
  }));
}

/**
 * Rule-driven statutory annual income tax calculator supporting:
 * - Employer Recognized Provident Fund inclusion in taxable salary income
 * - Statutory salary allowance exemption (e.g. min(1/3rd, cap) under BD Income Tax Act 2023)
 * - Progressive tax slabs with optional dependent threshold expansion
 * - Investment tax rebate (min(grossTax, invRate% * eligibleInv, incRate% * taxableIncome, maxCap))
 * - Zone-based statutory minimum tax when taxable income exceeds the 0% threshold
 */
export function calculateStatutoryAnnualIncomeTax(
  input: StatutoryAnnualTaxInput,
): StatutoryAnnualTaxResult {
  const annualGrossCash = toNonNegativeDecimal(input.annualGrossCashSalary);
  const annualEmployeePf = toNonNegativeDecimal(input.annualEmployeePf);
  const annualEmployerPf = toNonNegativeDecimal(input.annualEmployerPf);
  const declaredEligibleInvestment = toNonNegativeDecimal(input.declaredEligibleInvestment);
  const declaredExemptions = toNonNegativeDecimal(input.declaredManualExemptions);
  const cfg = input.ruleConfig ?? null;

  const employerPfAddition =
    cfg?.includeEmployerSocialSecurityInTaxableSalary ? annualEmployerPf : ZERO;

  const totalSalaryIncome = annualGrossCash.plus(employerPfAddition);

  let statutorySalaryExemption = ZERO;
  if (cfg?.salaryExemption?.mode === 'min_fraction_or_cap' && totalSalaryIncome.gt(ZERO)) {
    const { divisor, fraction, capAmount } = cfg.salaryExemption;
    const proportional =
      divisor && divisor > 0
        ? totalSalaryIncome.div(new Decimal(divisor))
        : fraction && fraction > 0
          ? totalSalaryIncome.mul(new Decimal(fraction))
          : ZERO;
    const cap = capAmount > 0 ? new Decimal(capAmount) : proportional;
    statutorySalaryExemption = Decimal.min(proportional, cap).toDecimalPlaces(2);
  }

  const totalExemptions = statutorySalaryExemption.plus(declaredExemptions);
  const taxableIncome = Decimal.max(ZERO, totalSalaryIncome.minus(totalExemptions)).toDecimalPlaces(2);

  const thresholdBonus =
    input.hasDisabledDependent && cfg?.disabledDependentThresholdAddition
      ? Number(cfg.disabledDependentThresholdAddition)
      : 0;
  const effectiveBrackets = applyThresholdAdditionToBrackets(input.brackets, thresholdBonus);

  const grossTax = calculateProgressiveAnnualTax(taxableIncome, effectiveBrackets);

  // Determine the 0% tax-free ceiling from the effective brackets
  const zeroBracket = effectiveBrackets.find((b) => b.ratePercent === 0 && b.to !== null);
  const zeroTaxCeiling = zeroBracket?.to != null ? new Decimal(zeroBracket.to) : ZERO;

  let eligibleInvestment = declaredEligibleInvestment;
  if (cfg?.investmentRebate) {
    if (cfg.investmentRebate.eligibleIncludesEmployeePf) {
      eligibleInvestment = eligibleInvestment.plus(annualEmployeePf);
    }
    if (cfg.investmentRebate.eligibleIncludesEmployerPf) {
      eligibleInvestment = eligibleInvestment.plus(annualEmployerPf);
    }
  }

  let investmentRebate = ZERO;
  if (cfg?.investmentRebate && grossTax.gt(ZERO) && taxableIncome.gt(zeroTaxCeiling)) {
    const r = cfg.investmentRebate;
    const byInvestment = eligibleInvestment
      .mul(new Decimal(r.eligibleInvestmentRatePct))
      .div(HUNDRED);
    const byIncome = taxableIncome.mul(new Decimal(r.taxableIncomeRatePct)).div(HUNDRED);
    const byCap = r.maxCap > 0 ? new Decimal(r.maxCap) : grossTax;
    investmentRebate = Decimal.min(grossTax, byInvestment, byIncome, byCap).toDecimalPlaces(2);
  }

  let annualNetTax = Decimal.max(ZERO, grossTax.minus(investmentRebate)).toDecimalPlaces(2);
  let minimumTaxApplied = ZERO;

  if (cfg?.minimumTax && taxableIncome.gt(zeroTaxCeiling) && zeroTaxCeiling.gt(ZERO)) {
    const zoneKey =
      (input.taxZone && input.taxZone.trim()) ||
      cfg.minimumTax.defaultZone ||
      'standard';
    const rawMin = cfg.minimumTax.byZone[zoneKey];
    if (typeof rawMin === 'number' && rawMin > 0) {
      const floor = new Decimal(rawMin);
      if (annualNetTax.lt(floor)) {
        minimumTaxApplied = floor.toDecimalPlaces(2);
        annualNetTax = floor.toDecimalPlaces(2);
      }
    }
  }

  const monthlyWithholding = annualNetTax.div(TWELVE).toDecimalPlaces(2);

  return {
    annualGrossCash: annualGrossCash.toDecimalPlaces(2),
    employerPfAddition: employerPfAddition.toDecimalPlaces(2),
    totalSalaryIncome: totalSalaryIncome.toDecimalPlaces(2),
    statutorySalaryExemption,
    declaredExemptions: declaredExemptions.toDecimalPlaces(2),
    totalExemptions: totalExemptions.toDecimalPlaces(2),
    taxableIncome,
    grossTax,
    eligibleInvestment: eligibleInvestment.toDecimalPlaces(2),
    investmentRebate,
    minimumTaxApplied,
    annualNetTax,
    monthlyWithholding,
  };
}

function toNonNegativeDecimal(value: Decimal | number | string | null | undefined): Decimal {
  if (value === null || value === undefined || value === '') return ZERO;
  try {
    const d = value instanceof Decimal ? value : new Decimal(value);
    return d.isNegative() ? ZERO : d;
  } catch {
    return ZERO;
  }
}
