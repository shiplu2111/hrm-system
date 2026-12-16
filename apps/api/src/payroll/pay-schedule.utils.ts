import type { PayScheduleFrequency } from '@hrm/shared-types';

function daysInMonthUtc(year: number, monthIndex0: number): number {
  return new Date(Date.UTC(year, monthIndex0 + 1, 0)).getUTCDate();
}

function toDateOnly(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function parseUtcDateOnly(dateOnly: string): Date {
  const [y, m, d] = dateOnly.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function clampDayDate(year: number, monthIndex0: number, dayOfMonth: number): Date {
  const lastDay = daysInMonthUtc(year, monthIndex0);
  const clamped = Math.min(Math.max(1, dayOfMonth), lastDay);
  return new Date(Date.UTC(year, monthIndex0, clamped));
}

function lastWorkingDayOfMonth(year: number, monthIndex0: number): Date {
  const last = daysInMonthUtc(year, monthIndex0);
  const dt = new Date(Date.UTC(year, monthIndex0, last));
  while (dt.getUTCDay() === 0 || dt.getUTCDay() === 6) {
    dt.setUTCDate(dt.getUTCDate() - 1);
  }
  return dt;
}

function nextWeekdayOnOrAfter(anchor: Date, targetDow: number, minOffsetDays = 0): Date {
  const start = new Date(anchor.getTime());
  start.setUTCDate(start.getUTCDate() + minOffsetDays);
  const diff = (targetDow - start.getUTCDay() + 7) % 7;
  start.setUTCDate(start.getUTCDate() + diff);
  return start;
}

function extractDayNumber(rule: string, explicitDay?: number | null): number | null {
  if (typeof explicitDay === 'number' && explicitDay >= 1 && explicitDay <= 31) {
    return explicitDay;
  }
  const m = rule.trim().match(/^(\d{1,2})(?:st|nd|rd|th)?\s+of\s+month$/i) ?? rule.trim().match(/^day_(\d{1,2})$/i);
  if (m) {
    const num = Number(m[1]);
    if (num >= 1 && num <= 31) return num;
  }
  return null;
}

/** Computes the next cut-off date on or after `asOfDateOnly` (`YYYY-MM-DD`). */
export function computeNextCutOffDate(
  frequency: PayScheduleFrequency,
  cutOffRule: string,
  cutOffDay: number | null,
  asOfDateOnly: string,
): string {
  const asOf = parseUtcDateOnly(asOfDateOnly);
  const norm = cutOffRule.trim().toLowerCase();

  if (frequency === 'weekly') {
    const dow = norm.includes('friday')
      ? 5
      : norm.includes('thursday')
        ? 4
        : norm.includes('wednesday')
          ? 3
          : norm.includes('saturday')
            ? 6
            : 0; // Sunday default
    return toDateOnly(nextWeekdayOnOrAfter(asOf, dow));
  }

  if (frequency === 'bi_weekly') {
    // Deterministic 14-day anchor on Thursday 2026-01-01
    const epoch = Date.UTC(2026, 0, 1);
    const dow = norm.includes('friday') ? 5 : 4;
    const base = nextWeekdayOnOrAfter(new Date(epoch), dow);
    const msPer14Days = 14 * 86_400_000;
    const elapsed = asOf.getTime() - base.getTime();
    const k = Math.max(0, Math.ceil(elapsed / msPer14Days));
    return toDateOnly(new Date(base.getTime() + k * msPer14Days));
  }

  if (frequency === 'semi_monthly') {
    const y = asOf.getUTCFullYear();
    const m = asOf.getUTCMonth();
    const fifteenth = clampDayDate(y, m, 15);
    if (asOf <= fifteenth) return toDateOnly(fifteenth);
    return toDateOnly(clampDayDate(y, m, 31));
  }

  // Monthly
  const y = asOf.getUTCFullYear();
  const m = asOf.getUTCMonth();
  if (norm.includes('last day') || norm === 'last_day') {
    return toDateOnly(clampDayDate(y, m, 31));
  }
  const day = extractDayNumber(cutOffRule, cutOffDay) ?? 25;
  const candidate = clampDayDate(y, m, day);
  if (candidate >= asOf) {
    return toDateOnly(candidate);
  }
  return toDateOnly(clampDayDate(y, m + 1, day));
}

/** Computes the next pay disbursement date on or after `asOfDateOnly` (and `>= cutOffDateOnly` when provided). */
export function computeNextPayDate(
  frequency: PayScheduleFrequency,
  paymentDayRule: string,
  paymentDay: number | null,
  asOfDateOnly: string,
  cutOffDateOnly?: string | null,
): string {
  const asOf = parseUtcDateOnly(asOfDateOnly);
  const anchor = cutOffDateOnly ? parseUtcDateOnly(cutOffDateOnly) : asOf;
  const norm = paymentDayRule.trim().toLowerCase();

  if (frequency === 'weekly') {
    const dow = norm.includes('friday') ? 5 : norm.includes('monday') ? 1 : 2; // Tuesday default
    const candidate = nextWeekdayOnOrAfter(anchor, dow, anchor.getTime() === asOf.getTime() ? 0 : 1);
    return toDateOnly(candidate >= asOf ? candidate : nextWeekdayOnOrAfter(asOf, dow));
  }

  if (frequency === 'bi_weekly') {
    const dow = norm.includes('tuesday') ? 2 : 5; // Following Friday default
    const candidate = nextWeekdayOnOrAfter(anchor, dow, 1);
    return toDateOnly(candidate);
  }

  const y = anchor.getUTCFullYear();
  const m = anchor.getUTCMonth();

  if (norm.includes('next month') || norm === 'next_month_1' || norm === 'first_of_next_month') {
    const day = extractDayNumber(paymentDayRule, paymentDay) ?? 1;
    const candidate = clampDayDate(y, m + 1, day);
    return toDateOnly(candidate >= asOf ? candidate : clampDayDate(y, m + 2, day));
  }

  if (norm.includes('last working') || norm === 'last_working_day') {
    const candidate = lastWorkingDayOfMonth(y, m);
    if (candidate >= anchor && candidate >= asOf) {
      return toDateOnly(candidate);
    }
    return toDateOnly(lastWorkingDayOfMonth(y, m + 1));
  }

  if (frequency === 'semi_monthly') {
    const candidate15 = clampDayDate(y, m, 15);
    const candidateEnd = lastWorkingDayOfMonth(y, m);
    if (anchor <= candidate15 && asOf <= candidate15) return toDateOnly(candidate15);
    if (anchor <= candidateEnd && asOf <= candidateEnd) return toDateOnly(candidateEnd);
    return toDateOnly(clampDayDate(y, m + 1, 15));
  }

  const explicit = extractDayNumber(paymentDayRule, paymentDay);
  if (explicit !== null) {
    const candidate = clampDayDate(y, m, explicit);
    if (candidate >= anchor && candidate >= asOf) {
      return toDateOnly(candidate);
    }
    return toDateOnly(clampDayDate(y, m + 1, explicit));
  }

  const fallback = lastWorkingDayOfMonth(y, m);
  return toDateOnly(fallback >= asOf ? fallback : lastWorkingDayOfMonth(y, m + 1));
}
