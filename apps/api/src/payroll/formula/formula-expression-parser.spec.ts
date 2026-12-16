import { PayFormulaValidationError } from './formula-validator';
import { buildPayFormulaRuleFromText } from './formula-expression-parser';
import { evaluatePayFormulaRule } from './formula-interpreter';
import { Decimal } from '@prisma/client/runtime/library';

describe('formula-expression-parser', () => {
  it('compiles condition and action expressions with operator precedence and executes through Decimal interpreter', () => {
    const ast = buildPayFormulaRuleFromText({
      conditionText: 'employee.worked_hours > shift.standard_hours',
      actionText: '(employee.worked_hours - shift.standard_hours) * employee.hourly_rate * shift.ot_multiplier',
    });

    const evalRes = evaluatePayFormulaRule(ast, {
      employee: {
        worked_hours: new Decimal(10),
        days_worked: new Decimal(1),
        hourly_rate: new Decimal(50),
      },
      shift: {
        standard_hours: new Decimal(8),
        ot_multiplier: new Decimal(1.5),
      },
      attendance: { status: 'present', unpaid_days: new Decimal(0) },
      payroll: {
        basic_salary: new Decimal(8000),
        gross_earnings: new Decimal(9000),
        working_days_in_period: new Decimal(22),
      },
      loan: {
        installment_amount: new Decimal(0),
        remaining_balance: new Decimal(0),
        active_count: new Decimal(0),
      },
    });

    expect(evalRes.conditionMet).toBe(true);
    expect(evalRes.amount.toFixed(2)).toBe('150.00');
  });

  it('maps friendly aliases and rejects unknown identifiers', () => {
    const ast = buildPayFormulaRuleFromText({
      actionText: 'basic_salary * 0.1 + 500',
    });
    expect(ast.when).toBeUndefined();

    expect(() =>
      buildPayFormulaRuleFromText({
        actionText: 'process.exit(1)',
      }),
    ).toThrow(PayFormulaValidationError);
  });
});
