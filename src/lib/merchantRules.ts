import type { MerchantRule } from "@/db/types";

export function extractLearnableKeyword(note: string): string | null {
  const cleaned = note
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/(?:rp\s*)?\d+(?:[.,]\d+)*(?:\s*(?:jt|rb|k))?/gi, " ")
    .replace(/[^\p{L}\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

  if (cleaned.length < 3) return null;
  return cleaned.slice(0, 36).trim();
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
