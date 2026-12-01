import type { MerchantRule } from "@/db/types";

const GENERIC_STOPWORDS = new Set([
  "makan",
  "minum",
  "lunch",
  "dinner",
  "breakfast",
  "jajan",
  "beli",
  "bayar",
  "expense",
  "income",
  "transfer",
  "split",
  "patungan",
  "misc",
  "other",
]);

export function extractLearnableKeyword(note: string): string | null {
  const trimmed = note.trim();
  if (/^(?:split|patungan)\b/i.test(trimmed)) return null;

  const cleaned = trimmed
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/(?:rp\s*)?\d+(?:[.,]\d+)*(?:\s*(?:jt|rb|k))?/gi, " ")
    .replace(/[^\p{L}\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

  const candidate = cleaned
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .join(" ")
    .slice(0, 36)
    .trim();

  if (candidate.length < 3 || GENERIC_STOPWORDS.has(candidate)) return null;
  return candidate;
}

export function matchMerchantRule(
  note: string,
  rules: MerchantRule[]
): MerchantRule | null {
  const haystack = note.trim().toLowerCase();
  if (haystack.length < 2 || rules.length === 0) return null;

  const matches = rules.filter((r) => {
    const kw = r.keyword.trim().toLowerCase();
    return kw.length >= 2 && haystack.includes(kw);
  });

  if (matches.length === 0) return null;

  matches.sort((a, b) => {
    if (b.keyword.length !== a.keyword.length) {
      return b.keyword.length - a.keyword.length;
    }
    return b.hitCount - a.hitCount;
  });

  return matches[0];
}
