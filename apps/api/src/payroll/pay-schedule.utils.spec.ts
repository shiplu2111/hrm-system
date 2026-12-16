import { computeNextCutOffDate, computeNextPayDate } from './pay-schedule.utils';

describe('pay-schedule.utils', () => {
  it('computes monthly cut-off and last working day pay date within current month when before cut-off', () => {
    const cutOff = computeNextCutOffDate('monthly', '25th of month', 25, '2026-08-10');
    expect(cutOff).toBe('2026-08-25');

    // Aug 31, 2026 is Monday -> last working day is Aug 31
    const pay = computeNextPayDate('monthly', 'Last working day', null, '2026-08-10', cutOff);
    expect(pay).toBe('2026-08-31');
  });

  it('rolls monthly cut-off to next month when asOf is after cut-off day', () => {
    const cutOff = computeNextCutOffDate('monthly', '25th of month', 25, '2026-08-27');
    expect(cutOff).toBe('2026-09-25');

    const pay = computeNextPayDate('monthly', 'Last working day', null, '2026-08-27', cutOff);
    expect(pay).toBe('2026-09-30');
  });

  it('clamps monthly day rules to February month length and handles weekend last working day', () => {
    const cutOff = computeNextCutOffDate('monthly', '31st of month', 31, '2026-02-01');
    expect(cutOff).toBe('2026-02-28');

    // Jan 31, 2026 is Saturday -> last working day is Friday Jan 30
    const payJan = computeNextPayDate('monthly', 'Last working day', null, '2026-01-15', '2026-01-25');
    expect(payJan).toBe('2026-01-30');
  });

  it('computes weekly and bi-weekly milestones deterministically', () => {
    const weeklyCut = computeNextCutOffDate('weekly', 'Every Sunday', null, '2026-12-16'); // Wednesday
    expect(weeklyCut).toBe('2026-12-20'); // Sunday
    const weeklyPay = computeNextPayDate('weekly', 'Every Tuesday', null, '2026-12-16', weeklyCut);
    expect(weeklyPay).toBe('2026-12-22'); // Following Tuesday

    const biWeeklyCut = computeNextCutOffDate('bi_weekly', 'Alternate Thursdays', null, '2026-01-01');
    expect(biWeeklyCut).toBe('2026-01-01');
    const biWeeklyPay = computeNextPayDate('bi_weekly', 'Following Friday', null, '2026-01-01', biWeeklyCut);
    expect(biWeeklyPay).toBe('2026-01-02');
  });
});
