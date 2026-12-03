import { describe, expect, it } from "vitest";
import { fetchLiveFxRates, invertBaseIdrRates, isFxStale } from "../fx";

describe("invertBaseIdrRates", () => {
  it("converts base=IDR rates into integer IDR per currency unit", () => {
    const inverted = invertBaseIdrRates({
      USD: 1 / 16250,
      SGD: 1 / 12100,
      MYR: 1 / 3650,
      JPY: 1 / 108,
      EUR: 1 / 17600,
      AUD: 1 / 10500,
    });
    expect(inverted.USD).toBe(16250);
    expect(inverted.SGD).toBe(12100);
    expect(inverted.MYR).toBe(3650);
    expect(inverted.JPY).toBe(108);
    expect(inverted.EUR).toBe(17600);
    expect(inverted.AUD).toBe(10500);
  });

  it("ignores invalid or non-positive values", () => {
    const inverted = invertBaseIdrRates({
      USD: 0,
      SGD: -1,
      MYR: "bad",
      JPY: 0.01,
    });
    expect(inverted.USD).toBeUndefined();
    expect(inverted.SGD).toBeUndefined();
    expect(inverted.MYR).toBeUndefined();
    expect(inverted.JPY).toBe(100);
  });
});

describe("fetchLiveFxRates", () => {
  it("uses ExchangeRate-API primary endpoint when valid", async () => {
    const mockFetch = (async () => ({
      ok: true,
      json: async () => ({
        rates: {
          USD: 1 / 16000,
          SGD: 1 / 12000,
          MYR: 1 / 3600,
          JPY: 1 / 105,
        },
      }),
    })) as unknown as typeof fetch;

    const res = await fetchLiveFxRates(mockFetch);
    expect(res.source).toBe("ExchangeRate-API");
    expect(res.rates.USD).toBe(16000);
    expect(res.rates.JPY).toBe(105);
  });

  it("falls back to Frankfurter when primary fails", async () => {
    let callIdx = 0;
    const mockFetch = (async () => {
      callIdx += 1;
      if (callIdx === 1) {
        return { ok: false, status: 503 };
      }
      return {
        ok: true,
        json: async () => ({
          rates: {
            USD: 1 / 16150,
            SGD: 1 / 12050,
            EUR: 1 / 17500,
          },
        }),
      };
    }) as unknown as typeof fetch;

    const res = await fetchLiveFxRates(mockFetch);
    expect(res.source).toBe("Frankfurter (ECB)");
    expect(res.rates.USD).toBe(16150);
    expect(res.rates.EUR).toBe(17500);
  });

  it("throws when both providers fail", async () => {
    const mockFetch = (async () => {
      throw new Error("Offline");
    }) as unknown as typeof fetch;
    await expect(fetchLiveFxRates(mockFetch)).rejects.toThrow("Unable to fetch live FX rates");
  });
});

describe("isFxStale", () => {
  it("treats missing or 24h-old timestamps as stale", () => {
    const now = 1_750_000_000_000;
    expect(isFxStale(undefined, 86_400_000, now)).toBe(true);
    expect(isFxStale(now - 86_400_000, 86_400_000, now)).toBe(true);
    expect(isFxStale(now - 3_600_000, 86_400_000, now)).toBe(false);
  });
});
