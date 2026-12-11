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

export interface FxHistoryPoint {
  date: string;
  rate: number;
}

export interface FxHistorySeries {
  code: string;
  days: number;
  points: FxHistoryPoint[];
  latest: number;
  min: number;
  max: number;
  deltaPct: number;
  fetchedAt: number;
}

function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

export function buildFxHistorySeries(
  code: string,
  days: number,
  rawRatesByDate: Record<string, Record<string, unknown>> | undefined | null,
  fetchedAt = Date.now()
): FxHistorySeries {
  const points: FxHistoryPoint[] = [];
  if (rawRatesByDate) {
    const sortedDates = Object.keys(rawRatesByDate).sort();
    for (const date of sortedDates) {
      const idrVal = rawRatesByDate[date]?.IDR;
      if (typeof idrVal === "number" && Number.isFinite(idrVal) && idrVal > 0) {
        points.push({ date, rate: Math.round(idrVal) });
      }
    }
  }
  const latest = points.length > 0 ? points[points.length - 1].rate : 0;
  const first = points.length > 0 ? points[0].rate : 0;
  const min = points.length > 0 ? Math.min(...points.map((p) => p.rate)) : 0;
  const max = points.length > 0 ? Math.max(...points.map((p) => p.rate)) : 0;
  const deltaPct =
    first > 0 ? Math.round(((latest - first) / first) * 1000) / 10 : 0;

  return {
    code,
    days,
    points,
    latest,
    min,
    max,
    deltaPct,
    fetchedAt,
  };
}

const FX_HISTORY_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

export async function fetchFxHistory(
  code: string,
  days: 7 | 30 | 90 = 30,
  fetchImpl: typeof fetch = fetch
): Promise<FxHistorySeries> {
  const cacheKey = `alokasi_fx_history_${code}_${days}`;
  try {
    const raw = localStorage.getItem(cacheKey);
    if (raw) {
      const cached = JSON.parse(raw) as FxHistorySeries;
      if (
        cached?.points?.length >= 2 &&
        Date.now() - (cached.fetchedAt ?? 0) < FX_HISTORY_CACHE_TTL_MS
      ) {
        return cached;
      }
    }
  } catch {
    // Ignore cache read failures
  }

  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - days);

  const url = `https://api.frankfurter.dev/v1/${toIsoDate(start)}..${toIsoDate(
    end
  )}?base=${encodeURIComponent(code)}&symbols=IDR`;

  const data = (await fetchJsonWithTimeout(url, fetchImpl)) as {
    rates?: Record<string, Record<string, unknown>>;
  };

  const series = buildFxHistorySeries(code, days, data?.rates);
  if (series.points.length < 2) {
    throw new Error(`No historical FX data for ${code}`);
  }

  try {
    localStorage.setItem(cacheKey, JSON.stringify(series));
  } catch {
    // Ignore storage quota issues
  }

  return series;
}
