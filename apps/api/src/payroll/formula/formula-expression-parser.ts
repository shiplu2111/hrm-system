import {
  PAY_FORMULA_REF_PATHS,
  type PayFormulaCompareOp,
  type PayFormulaCondition,
  type PayFormulaExpression,
  type PayFormulaRule,
} from '@hrm/shared-types';
import {
  PayFormulaValidationError,
  parsePayFormulaRule,
} from './formula-validator';

const ALLOWED_REFS = new Set<string>(PAY_FORMULA_REF_PATHS);

const SHORT_REF_ALIASES: Record<string, string> = {
  worked_hours: 'employee.worked_hours',
  daily_hours: 'employee.worked_hours',
  days_worked: 'employee.days_worked',
  hourly_rate: 'employee.hourly_rate',
  standard_hours: 'shift.standard_hours',
  ot_multiplier: 'shift.ot_multiplier',
  attendance_status: 'attendance.status',
  unpaid_days: 'attendance.unpaid_days',
  basic_salary: 'payroll.basic_salary',
  base_salary: 'payroll.basic_salary',
  gross_earnings: 'payroll.gross_earnings',
  gross_salary: 'payroll.gross_earnings',
  working_days_in_period: 'payroll.working_days_in_period',
  installment_amount: 'loan.installment_amount',
  remaining_balance: 'loan.remaining_balance',
  active_count: 'loan.active_count',
};

type Token =
  | { type: 'number'; value: number }
  | { type: 'string'; value: string }
  | { type: 'boolean'; value: boolean }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: string }
  | { type: 'paren'; value: '(' | ')' };

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i += 1;
      continue;
    }

    const two = input.slice(i, i + 2);
    if (two === '==' || two === '!=' || two === '>=' || two === '<=') {
      tokens.push({ type: 'op', value: two });
      i += 2;
      continue;
    }

    if ('+-*/><'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }

    if (ch === '"' || ch === "'") {
      const quote = ch;
      i += 1;
      let str = '';
      while (i < input.length && input[i] !== quote) {
        str += input[i];
        i += 1;
      }
      if (i >= input.length) {
        throw new PayFormulaValidationError('Unterminated string literal in expression');
      }
      i += 1;
      tokens.push({ type: 'string', value: str });
      continue;
    }

    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(input[i + 1] ?? ''))) {
      let numStr = '';
      while (i < input.length && /[0-9.]/.test(input[i])) {
        numStr += input[i];
        i += 1;
      }
      const num = Number(numStr);
      if (!Number.isFinite(num)) {
        throw new PayFormulaValidationError(`Invalid number "${numStr}"`);
      }
      tokens.push({ type: 'number', value: num });
      continue;
    }

    if (/[A-Za-z_]/.test(ch)) {
      let ident = '';
      while (i < input.length && /[A-Za-z0-9_.]/.test(input[i])) {
        ident += input[i];
        i += 1;
      }
      if (ident === 'true' || ident === 'false') {
        tokens.push({ type: 'boolean', value: ident === 'true' });
      } else {
        tokens.push({ type: 'ident', value: ident });
      }
      continue;
    }

    throw new PayFormulaValidationError(`Unsupported character "${ch}" in expression`);
  }

  return tokens;
}

class ExprParser {
  private pos = 0;

  constructor(private readonly tokens: Token[]) {}

  parseAll(): PayFormulaExpression {
    if (this.tokens.length === 0) {
      throw new PayFormulaValidationError('Expression cannot be empty');
    }
    const expr = this.parseAddSub();
    if (this.pos < this.tokens.length) {
      const next = this.tokens[this.pos];
      throw new PayFormulaValidationError(`Unexpected token in expression: ${JSON.stringify(next)}`);
    }
    return expr;
  }

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }

  private consume(): Token {
    const tok = this.tokens[this.pos];
    this.pos += 1;
    return tok;
  }

  private parseAddSub(): PayFormulaExpression {
    let left = this.parseMulDiv();
    while (true) {
      const tok = this.peek();
      if (tok?.type === 'op' && (tok.value === '+' || tok.value === '-')) {
        this.consume();
        const right = this.parseMulDiv();
        left = { op: tok.value === '+' ? 'add' : 'sub', args: [left, right] };
      } else {
        break;
      }
    }
    return left;
  }

  private parseMulDiv(): PayFormulaExpression {
    let left = this.parseUnary();
    while (true) {
      const tok = this.peek();
      if (tok?.type === 'op' && (tok.value === '*' || tok.value === '/')) {
        this.consume();
        const right = this.parseUnary();
        left = { op: tok.value === '*' ? 'mul' : 'div', args: [left, right] };
      } else {
        break;
      }
    }
    return left;
  }

  private parseUnary(): PayFormulaExpression {
    const tok = this.peek();
    if (tok?.type === 'op' && tok.value === '-') {
      this.consume();
      const inner = this.parseUnary();
      if ('lit' in inner && typeof inner.lit === 'number') {
        return { lit: -inner.lit };
      }
      return { op: 'sub', args: [{ lit: 0 }, inner] };
    }
    return this.parsePrimary();
  }

  private parsePrimary(): PayFormulaExpression {
    const tok = this.peek();
    if (!tok) {
      throw new PayFormulaValidationError('Unexpected end of expression');
    }

    if (tok.type === 'number' || tok.type === 'string' || tok.type === 'boolean') {
      this.consume();
      return { lit: tok.value };
    }

    if (tok.type === 'ident') {
      this.consume();
      const canonical = SHORT_REF_ALIASES[tok.value] ?? tok.value;
      if (!ALLOWED_REFS.has(canonical)) {
        throw new PayFormulaValidationError(
          `Unknown variable "${tok.value}". Allowed variables: ${PAY_FORMULA_REF_PATHS.join(', ')}`,
        );
      }
      return { ref: canonical };
    }

    if (tok.type === 'paren' && tok.value === '(') {
      this.consume();
      const expr = this.parseAddSub();
      const closing = this.peek();
      if (closing?.type !== 'paren' || closing.value !== ')') {
        throw new PayFormulaValidationError('Missing closing ")" parenthesis');
      }
      this.consume();
      return expr;
    }

    throw new PayFormulaValidationError(`Unexpected token in expression: ${JSON.stringify(tok)}`);
  }
}

const COMPARE_SYMBOL_TO_OP: Record<string, PayFormulaCompareOp> = {
  '==': 'eq',
  '!=': 'ne',
  '>': 'gt',
  '>=': 'gte',
  '<': 'lt',
  '<=': 'lte',
};

export function parseFormulaExpressionText(text: string): PayFormulaExpression {
  const tokens = tokenize(text);
  return new ExprParser(tokens).parseAll();
}

export function parseFormulaConditionText(text: string): PayFormulaCondition {
  const tokens = tokenize(text);
  let compareIndex = -1;
  let depth = 0;

  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i];
    if (t.type === 'paren') {
      depth += t.value === '(' ? 1 : -1;
      continue;
    }
    if (depth === 0 && t.type === 'op' && t.value in COMPARE_SYMBOL_TO_OP) {
      if (compareIndex !== -1) {
        throw new PayFormulaValidationError(
          'Condition must use a single comparison (==, !=, >, >=, <, <=)',
        );
      }
      compareIndex = i;
    }
  }

  if (compareIndex <= 0 || compareIndex >= tokens.length - 1) {
    throw new PayFormulaValidationError(
      'Condition must compare two values (e.g. employee.worked_hours > shift.standard_hours)',
    );
  }

  const compareTok = tokens[compareIndex] as { type: 'op'; value: string };
  const left = new ExprParser(tokens.slice(0, compareIndex)).parseAll();
  const right = new ExprParser(tokens.slice(compareIndex + 1)).parseAll();

  return {
    op: COMPARE_SYMBOL_TO_OP[compareTok.value],
    left,
    right,
  };
}

export function buildPayFormulaRuleFromText(input: {
  conditionText?: string | null;
  actionText: string;
  elseText?: string | null;
}): PayFormulaRule {
  const trimmedAction = input.actionText.trim();
  if (!trimmedAction) {
    throw new PayFormulaValidationError('Action formula expression is required');
  }

  const thenExpr = parseFormulaExpressionText(trimmedAction);
  const rawRule: PayFormulaRule = {
    version: 1,
    then: thenExpr,
  };

  const trimmedCondition = (input.conditionText ?? '').trim();
  if (trimmedCondition) {
    rawRule.when = parseFormulaConditionText(trimmedCondition);
  }

  const trimmedElse = (input.elseText ?? '').trim();
  if (trimmedElse) {
    rawRule.else = parseFormulaExpressionText(trimmedElse);
  }

  return parsePayFormulaRule(rawRule);
}
