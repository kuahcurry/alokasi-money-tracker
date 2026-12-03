export const SUPPORTED_FX_CODES = ["USD", "SGD", "MYR", "JPY", "EUR", "AUD"] as const;

export interface LiveFxResult {
  rates: Record<string, number>;
  source: string;
  updatedAt: number;
}

const FX_FETCH_TIMEOUT_MS = 9000;

/**
 * Converts base=IDR rates (1 IDR = X currency) into IDR per 1 unit of foreign currency.
 */
export function invertBaseIdrRates(
  rawRates: Record<string, unknown> | undefined | null
): Record<string, number> {
  const result: Record<string, number> = {};
  if (!rawRates) return result;

  for (const code of SUPPORTED_FX_CODES) {
    const val = rawRates[code];
    if (typeof val === "number" && Number.isFinite(val) && val > 0) {
      result[code] = Math.max(1, Math.round(1 / val));
    }
  }
  return result;
}

async function fetchJsonWithTimeout(
  url: string,
  fetchImpl: typeof fetch
): Promise<unknown> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), FX_FETCH_TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as unknown;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

/**
 * Fetches live foreign exchange rates against IDR without requiring any API key.
 * Primary: open.er-api.com (ExchangeRate-API open endpoint)
 * Fallback: api.frankfurter.dev (ECB reference rates)
 */
export async function fetchLiveFxRates(
  fetchImpl: typeof fetch = fetch
): Promise<LiveFxResult> {
  const errors: string[] = [];

  try {
    const data = (await fetchJsonWithTimeout(
      "https://open.er-api.com/v6/latest/IDR",
      fetchImpl
    )) as { rates?: Record<string, unknown> };
    const inverted = invertBaseIdrRates(data?.rates);
    if (Object.keys(inverted).length >= 3) {
      return {
        rates: inverted,
        source: "ExchangeRate-API",
        updatedAt: Date.now(),
      };
    }
    errors.push("ExchangeRate-API returned incomplete rates");
  } catch (err) {
    errors.push(err instanceof Error ? err.message : "ExchangeRate-API failed");
  }

  try {
    const symbols = SUPPORTED_FX_CODES.join(",");
    const data = (await fetchJsonWithTimeout(
      `https://api.frankfurter.dev/v1/latest?base=IDR&symbols=${symbols}`,
      fetchImpl
    )) as { rates?: Record<string, unknown> };
    const inverted = invertBaseIdrRates(data?.rates);
    if (Object.keys(inverted).length >= 3) {
      return {
        rates: inverted,
        source: "Frankfurter (ECB)",
        updatedAt: Date.now(),
      };
    }
    errors.push("Frankfurter returned incomplete rates");
  } catch (err) {
    errors.push(err instanceof Error ? err.message : "Frankfurter failed");
  }

  throw new Error(`Unable to fetch live FX rates (${errors.join("; ")})`);
}

export function isFxStale(
  updatedAt?: number,
  maxAgeMs = 24 * 60 * 60 * 1000,
  now = Date.now()
): boolean {
  if (!updatedAt || !Number.isFinite(updatedAt) || updatedAt <= 0) return true;
  return now - updatedAt >= maxAgeMs;
}
