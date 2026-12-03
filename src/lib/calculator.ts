export interface CalcResult {
  value: number | null;
  error?: string;
}

type Token =
  | { type: "num"; value: number }
  | { type: "op"; op: "+" | "-" | "*" | "/" }
  | { type: "paren"; paren: "(" | ")" };

function parseMoneyNumber(numStr: string): number {
  if (/^\d{1,3}(?:\.\d{3})+$/.test(numStr)) {
    return Number.parseFloat(numStr.replace(/\./g, ""));
  }
  if (/^\d{1,3}(?:,\d{3})+$/.test(numStr)) {
    return Number.parseFloat(numStr.replace(/,/g, ""));
  }
  const normalized = numStr.replace(",", ".");
  if ((normalized.match(/\./g) ?? []).length > 1) {
    throw new Error("Invalid number format");
  }
  const val = Number.parseFloat(normalized);
  if (!Number.isFinite(val)) {
    throw new Error("Invalid number");
  }
  return val;
}

function tokenizeExpression(raw: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < raw.length) {
    const ch = raw[i];

    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    if (ch === "(" || ch === ")") {
      tokens.push({ type: "paren", paren: ch });
      i += 1;
      continue;
    }

    if (ch === "+" || ch === "-") {
      tokens.push({ type: "op", op: ch });
      i += 1;
      continue;
    }

    if (ch === "*" || ch === "×" || ch === "x" || ch === "X") {
      tokens.push({ type: "op", op: "*" });
      i += 1;
      continue;
    }

    if (ch === "/" || ch === "÷") {
      tokens.push({ type: "op", op: "/" });
      i += 1;
      continue;
    }

    if (/\d/.test(ch)) {
      const slice = raw.slice(i);
      const numMatch = slice.match(/^\d+(?:[.,]\d+)*/);
      if (!numMatch) {
        throw new Error("Invalid number");
      }
      const numStr = numMatch[0];
      let val = parseMoneyNumber(numStr);
      i += numStr.length;

      // Optional whitespace before Indonesian unit shorthand
      let lookahead = i;
      while (lookahead < raw.length && raw[lookahead] === " ") {
        lookahead += 1;
      }
      const restLower = raw.slice(lookahead).toLowerCase();
      if (restLower.startsWith("juta")) {
        val *= 1_000_000;
        i = lookahead + 4;
      } else if (restLower.startsWith("ribu")) {
        val *= 1_000;
        i = lookahead + 4;
      } else if (restLower.startsWith("jt")) {
        val *= 1_000_000;
        i = lookahead + 2;
      } else if (restLower.startsWith("rb")) {
        val *= 1_000;
        i = lookahead + 2;
      } else if (/^[km](?![a-z])/.test(restLower)) {
        val *= restLower[0] === "k" ? 1_000 : 1_000_000;
        i = lookahead + 1;
      }

      tokens.push({ type: "num", value: val });
      continue;
    }

    throw new Error(`Unexpected character "${ch}"`);
  }

  return tokens;
}

/**
 * Safely evaluates IDR arithmetic expressions (supporting rb/k, jt/m, +, -, ×, ÷, and parentheses)
 * without using eval or dynamic code execution.
 */
export function evaluateMoneyExpression(raw: string): CalcResult {
  const cleaned = raw.trim().replace(/rp\.?/gi, "");
  if (!cleaned) return { value: null };

  try {
    const tokens = tokenizeExpression(cleaned);
    if (tokens.length === 0) return { value: null };

    let pos = 0;

    const peek = (): Token | undefined => tokens[pos];
    const consume = (): Token | undefined => tokens[pos++];

    const parseExpression = (): number => {
      let left = parseTerm();
      while (true) {
        const tok = peek();
        if (tok?.type === "op" && (tok.op === "+" || tok.op === "-")) {
          consume();
          const right = parseTerm();
          left = tok.op === "+" ? left + right : left - right;
        } else {
          break;
        }
      }
      return left;
    };

    const parseTerm = (): number => {
      let left = parseFactor();
      while (true) {
        const tok = peek();
        if (tok?.type === "op" && (tok.op === "*" || tok.op === "/")) {
          consume();
          const right = parseFactor();
          if (tok.op === "/") {
            if (right === 0) throw new Error("Cannot divide by zero");
            left = left / right;
          } else {
            left = left * right;
          }
        } else {
          break;
        }
      }
      return left;
    };

    const parseFactor = (): number => {
      const tok = peek();
      if (!tok) throw new Error("Incomplete expression");

      if (tok.type === "op" && (tok.op === "+" || tok.op === "-")) {
        consume();
        const inner = parseFactor();
        return tok.op === "-" ? -inner : inner;
      }

      if (tok.type === "paren" && tok.paren === "(") {
        consume();
        const inner = parseExpression();
        const closeTok = consume();
        if (closeTok?.type !== "paren" || closeTok.paren !== ")") {
          throw new Error("Missing closing parenthesis");
        }
        return inner;
      }

      if (tok.type === "num") {
        consume();
        return tok.value;
      }

      throw new Error("Unexpected token");
    };

    const rawResult = parseExpression();
    if (pos < tokens.length) {
      throw new Error("Trailing characters");
    }
    if (!Number.isFinite(rawResult)) {
      return { value: null, error: "Invalid result" };
    }
    return { value: Math.round(rawResult) };
  } catch (err) {
    return {
      value: null,
      error: err instanceof Error ? err.message : "Invalid expression",
    };
  }
}

export interface TaxDiscountBreakdown {
  subtotal: number;
  discountAmount: number;
  afterDiscount: number;
  serviceAmount: number;
  taxAmount: number;
  finalTotal: number;
}

/**
 * Computes discounted Indonesian dining/retail totals with service charge + PB1/PPN tax.
 */
export function computeTaxAndDiscount(opts: {
  subtotal: number;
  discountPct?: number;
  discountCap?: number;
  servicePct?: number;
  taxPct?: number;
}): TaxDiscountBreakdown {
  const subtotal = Math.max(0, Math.round(opts.subtotal));
  const discountPct = Math.max(0, opts.discountPct ?? 0);
  const discountCap = Math.max(0, Math.round(opts.discountCap ?? 0));
  const servicePct = Math.max(0, opts.servicePct ?? 0);
  const taxPct = Math.max(0, opts.taxPct ?? 0);

  let discountAmount = Math.round((subtotal * discountPct) / 100);
  if (discountCap > 0) {
    discountAmount = Math.min(discountAmount, discountCap);
  }
  discountAmount = Math.min(discountAmount, subtotal);

  const afterDiscount = Math.max(0, subtotal - discountAmount);
  const serviceAmount = Math.round((afterDiscount * servicePct) / 100);
  const taxAmount = Math.round(((afterDiscount + serviceAmount) * taxPct) / 100);
  const finalTotal = afterDiscount + serviceAmount + taxAmount;

  return {
    subtotal,
    discountAmount,
    afterDiscount,
    serviceAmount,
    taxAmount,
    finalTotal,
  };
}

/**
 * Converts a daily spending target into total cycle spend and % of allowance.
 */
export function computeBudgetReversePlan(opts: {
  dailyAmount: number;
  daysPerCycle?: number;
  allowance: number;
}): { cycleTotal: number; pctOfAllowance: number } {
  const dailyAmount = Math.max(0, Math.round(opts.dailyAmount));
  const days = Math.max(1, Math.round(opts.daysPerCycle ?? 30));
  const allowance = Math.max(0, Math.round(opts.allowance));
  const cycleTotal = dailyAmount * days;
  const pctOfAllowance =
    allowance > 0 ? Math.round((cycleTotal / allowance) * 10000) / 100 : 0;

  return { cycleTotal, pctOfAllowance };
}

/**
 * Computes monthly and daily saving pace needed to reach a target within a timeframe.
 */
export function computeGoalPace(opts: {
  targetAmount: number;
  currentAmount?: number;
  months: number;
}): { remaining: number; perMonth: number; perDay: number } {
  const target = Math.max(0, Math.round(opts.targetAmount));
  const current = Math.max(0, Math.round(opts.currentAmount ?? 0));
  const remaining = Math.max(0, target - current);
  const months = Math.max(1, Math.round(opts.months));

  const perMonth = Math.ceil(remaining / months);
  const perDay = Math.ceil(remaining / (months * 30));

  return { remaining, perMonth, perDay };
}
