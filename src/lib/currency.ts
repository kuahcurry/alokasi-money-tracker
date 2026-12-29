export interface FormatIDROptions {
  compact?: boolean;
  signed?: boolean;
  masked?: boolean;
}

const idFormatter = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 0,
});

export function formatIDR(amount: number, opts: FormatIDROptions = {}): string {
  const { compact = false, signed = false, masked = false } = opts;

  if (masked) {
    return "Rp ••••••";
  }

  const rounded = Math.round(Number.isFinite(amount) ? amount : 0);
  const abs = Math.abs(rounded);
  const signPrefix =
    rounded < 0 ? "-" : signed && rounded > 0 ? "+" : "";

  if (compact) {
    if (abs >= 999_500_000) {
      const val = (abs / 1_000_000_000).toFixed(1).replace(/\.0$/, "").replace(".", ",");
      return `${signPrefix}Rp ${val} M`;
    }
    if (abs >= 999_500) {
      const val = (abs / 1_000_000).toFixed(1).replace(/\.0$/, "").replace(".", ",");
      return `${signPrefix}Rp ${val} jt`;
    }
    if (abs >= 1_000) {
      const val = Math.round(abs / 1_000);
      return `${signPrefix}Rp ${idFormatter.format(val)} rb`;
    }
  }

  return `${signPrefix}Rp ${idFormatter.format(abs)}`;
}

function parseSingleToken(token: string): number {
  const cleaned = token.trim().toLowerCase().replace(/^rp\s*/i, "");
  if (!cleaned) return 0;

  let multiplier = 1;
  let numericPart = cleaned;

  if (cleaned.endsWith("juta")) {
    multiplier = 1_000_000;
    numericPart = cleaned.slice(0, -4);
  } else if (cleaned.endsWith("ribu") || cleaned.endsWith("rebu")) {
    multiplier = 1_000;
    numericPart = cleaned.slice(0, -4);
  } else if (cleaned.endsWith("jt")) {
    multiplier = 1_000_000;
    numericPart = cleaned.slice(0, -2);
  } else if (cleaned.endsWith("rb")) {
    multiplier = 1_000;
    numericPart = cleaned.slice(0, -2);
  } else if (cleaned.endsWith("k")) {
    multiplier = 1_000;
    numericPart = cleaned.slice(0, -1);
  }

  numericPart = numericPart.replace(/\s+/g, "");

  if (multiplier > 1) {
    const normalized = numericPart.replace(",", ".");
    const parsed = Number.parseFloat(normalized);
    if (!Number.isFinite(parsed)) return 0;
    return Math.round(parsed * multiplier);
  }

  const digitsOnly = numericPart.replace(/[.,]/g, "");
  if (!/^\d+$/.test(digitsOnly)) return 0;
  return Number.parseInt(digitsOnly, 10) || 0;
}

export function parseIDRInput(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) return 0;

  const expr = trimmed.replace(/\s+/g, "");
  if (expr.includes("+") || expr.includes("-")) {
    const parts = expr.split(/(?=[+-])/);
    let total = 0;
    for (const part of parts) {
      if (part.startsWith("-")) {
        total -= parseSingleToken(part.slice(1));
      } else if (part.startsWith("+")) {
        total += parseSingleToken(part.slice(1));
      } else {
        total += parseSingleToken(part);
      }
    }
    return Math.max(0, Math.round(total));
  }

  return Math.max(0, parseSingleToken(trimmed));
}

export function convertToIDR(
  foreignAmount: number,
  currency: string,
  rates: Record<string, number>
): number {
  if (!Number.isFinite(foreignAmount) || foreignAmount <= 0) return 0;
  if (currency === "IDR") return Math.round(foreignAmount);
  const rate = rates[currency] ?? 1;
  return Math.max(0, Math.round(foreignAmount * rate));
}
