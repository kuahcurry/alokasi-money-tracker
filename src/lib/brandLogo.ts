export interface BrandLogoSuggestion {
  name: string;
  domain: string;
  logoUrl: string;
}

const BRAND_SEARCH_TIMEOUT_MS = 6000;

export function buildFaviconFallbackUrl(domain: string): string {
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`;
}

/**
 * Searches an online company/brand directory (Clearbit Autocomplete API)
 * to retrieve official brand logos for subscriptions & services.
 */
export async function searchOnlineBrandLogos(
  query: string,
  fetchImpl: typeof fetch = fetch
): Promise<BrandLogoSuggestion[]> {
  const clean = query.trim();
  if (clean.length < 2) return [];

  const controller = new AbortController();
  const timer = globalThis.setTimeout(
    () => controller.abort(),
    BRAND_SEARCH_TIMEOUT_MS
  );

  try {
    const res = await fetchImpl(
      `https://autocomplete.clearbit.com/v1/companies/suggest?query=${encodeURIComponent(
        clean
      )}`,
      { signal: controller.signal }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as Array<{
      name?: string;
      domain?: string;
      logo?: string;
    }>;
    if (!Array.isArray(data)) return [];

    const seen = new Set<string>();
    const results: BrandLogoSuggestion[] = [];
    for (const item of data) {
      const domain = item.domain?.trim().toLowerCase();
      const name = item.name?.trim();
      if (!domain || !name || seen.has(domain)) continue;
      seen.add(domain);
      const logoUrl =
        item.logo && item.logo.startsWith("https://")
          ? item.logo
          : buildFaviconFallbackUrl(domain);
      results.push({ name, domain, logoUrl });
      if (results.length >= 5) break;
    }
    return results;
  } catch {
    return [];
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export function normalizeProductUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function formatStoreLinkLabel(rawUrl: string, index: number): {
  href: string;
  label: string;
} {
  const href = normalizeProductUrl(rawUrl);
  try {
    const host = new URL(href).hostname.replace(/^www\./i, "").toLowerCase();
    if (host.includes("shopee")) return { href, label: "Shopee" };
    if (host.includes("tokopedia")) return { href, label: "Tokopedia" };
    if (host.includes("lazada")) return { href, label: "Lazada" };
    if (host.includes("blibli")) return { href, label: "Blibli" };
    if (host.includes("bukalapak")) return { href, label: "Bukalapak" };
    if (host.includes("tiktok")) return { href, label: "TikTok Shop" };
    if (host.includes("amazon")) return { href, label: "Amazon" };
    if (host.includes("zalora")) return { href, label: "Zalora" };
    if (host.includes("ikea")) return { href, label: "IKEA" };
    const base = host.split(".")[0] ?? "";
    if (base) {
      return {
        href,
        label: base.charAt(0).toUpperCase() + base.slice(1),
      };
    }
  } catch {
    // Fallback below
  }
  return { href, label: `Link ${index + 1}` };
}
