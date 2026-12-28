import { describe, expect, it } from "vitest";
import {
  formatStoreLinkLabel,
  searchOnlineBrandLogos,
} from "@/lib/brandLogo";
import { CHANGELOG } from "@/lib/changelog";
import { buildFxHistorySeries } from "@/lib/fx";
import { resolveWalletCardTheme } from "@/lib/walletCardThemes";

describe("v0.1.9 utilities", () => {
  it("resolves recognizable Indonesian bank & e-wallet card themes", () => {
    expect(resolveWalletCardTheme("ShopeePay", "ewallet").id).toBe("shopeepay");
    expect(resolveWalletCardTheme("SeaBank", "bank").id).toBe("seabank");
    expect(resolveWalletCardTheme("DANA", "ewallet").id).toBe("dana");
    expect(resolveWalletCardTheme("GoPay", "ewallet").id).toBe("gopay");
    expect(resolveWalletCardTheme("Bank Jago", "bank").id).toBe("jago");
    expect(resolveWalletCardTheme("Tahapan Xpresi BCA", "bank").id).toBe("bca_xpresi");
  });

  it("builds sorted FX historical trend series with min, max, and deltaPct", () => {
    const series = buildFxHistorySeries("USD", 7, {
      "2026-12-03": { IDR: 16200 },
      "2026-12-01": { IDR: 16000 },
      "2026-12-02": { IDR: 15900 },
    });

    expect(series.points.map((p) => p.date)).toEqual([
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
    ]);
    expect(series.min).toBe(15900);
    expect(series.max).toBe(16200);
    expect(series.latest).toBe(16200);
    expect(series.deltaPct).toBe(1.3);
  });

  it("formats store links into clean e-commerce labels", () => {
    expect(formatStoreLinkLabel("https://shopee.co.id/product/123", 0)).toEqual({
      href: "https://shopee.co.id/product/123",
      label: "Shopee",
    });
    expect(formatStoreLinkLabel("tokopedia.com/store/item", 1)).toEqual({
      href: "https://tokopedia.com/store/item",
      label: "Tokopedia",
    });
  });

  it("parses online brand logo suggestions from autocomplete API", async () => {
    const mockFetch = (async () => ({
      ok: true,
      json: async () => [
        {
          name: "Netflix",
          domain: "netflix.com",
          logo: "https://logo.clearbit.com/netflix.com",
        },
        {
          name: "Spotify",
          domain: "spotify.com",
        },
      ],
    })) as unknown as typeof fetch;

    const results = await searchOnlineBrandLogos("net", mockFetch);
    expect(results).toHaveLength(2);
    expect(results[0]).toEqual({
      name: "Netflix",
      domain: "netflix.com",
      logoUrl: "https://logo.clearbit.com/netflix.com",
    });
    expect(results[1].logoUrl).toContain("google.com/s2/favicons");
    expect(CHANGELOG.some((c) => c.version === "0.1.9")).toBe(true);
  });
});
