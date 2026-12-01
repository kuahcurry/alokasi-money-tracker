import type { Bucket, SubBucket, Wallet } from "@/db/types";
import { parseIDRInput } from "./currency";

export interface ParsedNaturalEntry {
  type: "expense" | "extra_income";
  amount: number;
  note: string;
  bucketId?: string;
  subBucketId?: string;
  walletId?: string;
  tags: string[];
}

const INCOME_KEYWORDS = [
  "income",
  "gaji",
  "bonus",
  "freelance",
  "dapat",
  "terima",
  "masuk",
  "refund",
  "cashback",
  "uang saku",
];

const WALLET_ALIASES: Array<{ keywords: string[]; matchNames: string[] }> = [
  { keywords: ["cash", "tunai", "dompet"], matchNames: ["cash", "tunai"] },
  {
    keywords: ["bank", "debit", "bca", "mandiri", "bni", "bri", "jago", "seabank", "transfer"],
    matchNames: ["bank", "debit"],
  },
  {
    keywords: ["ewallet", "e-wallet", "gopay", "ovo", "dana", "shopeepay", "qris", "linkaja"],
    matchNames: ["e-wallet", "ewallet", "gopay", "ovo", "dana"],
  },
];

const CATEGORY_HINTS: Array<{
  keywords: string[];
  subNames: string[];
  bucketNames: string[];
}> = [
  {
    keywords: [
      "makan",
      "lunch",
      "dinner",
      "breakfast",
      "sarapan",
      "nasi",
      "warteg",
      "bakso",
      "mie",
      "ayam",
      "sate",
      "food",
      "grocery",
      "groceries",
      "belanja",
      "indomaret",
      "alfamart",
    ],
    subNames: ["food", "makan"],
    bucketNames: ["needs", "kebutuhan"],
  },
  {
    keywords: [
      "grab",
      "gojek",
      "maxim",
      "ojek",
      "bensin",
      "pertamax",
      "pertalite",
      "parkir",
      "tol",
      "transjakarta",
      "mrt",
      "krl",
      "bus",
      "commute",
      "transport",
    ],
    subNames: ["transport", "transportasi"],
    bucketNames: ["needs", "kebutuhan"],
  },
  {
    keywords: [
      "kopi",
      "coffee",
      "cafe",
      "latte",
      "matcha",
      "boba",
      "jajan",
      "snack",
      "starbucks",
      "kenangan",
      "fore",
      "tuku",
    ],
    subNames: ["coffee", "dining", "lifestyle"],
    bucketNames: ["wants", "keinginan"],
  },
  {
    keywords: [
      "nonton",
      "bioskop",
      "cinema",
      "game",
      "steam",
      "spotify",
      "netflix",
      "youtube",
      "entertainment",
    ],
    subNames: ["entertainment", "hiburan"],
    bucketNames: ["wants", "keinginan"],
  },
  {
    keywords: ["nabung", "saving", "savings", "tabungan", "darurat", "emergency", "invest"],
    subNames: ["emergency", "saving"],
    bucketNames: ["savings", "saving", "tabungan"],
  },
];

const AMOUNT_REGEX =
  /(?:rp\s*)?\d+(?:[.,]\d{1,3})*(?:\s*(?:jt|rb|k))?\b/gi;

export function parseNaturalExpense(
  raw: string,
  buckets: Bucket[],
  subBuckets: SubBucket[],
  wallets: Wallet[]
): ParsedNaturalEntry {
  const tags: string[] = [];
  let working = raw.replace(/#([a-zA-Z0-9_-]+)/g, (_, tag: string) => {
    const clean = tag.toLowerCase();
    if (!tags.includes(clean)) tags.push(clean);
    return " ";
  });

  const lowerAll = working.toLowerCase();
  const isIncome = INCOME_KEYWORDS.some((kw) =>
    new RegExp(`\\b${kw}\\b`, "i").test(lowerAll)
  );

  // Extract amount
  let amount = 0;
  const amountMatches = [...working.matchAll(AMOUNT_REGEX)];
  for (const match of amountMatches) {
    const token = match[0];
    const hasMultiplier = /(?:jt|rb|k)$/i.test(token.trim());
    const hasRp = /^rp/i.test(token.trim());
    const val = parseIDRInput(token);
    if (val > 0 && (hasMultiplier || hasRp || val >= 500)) {
      amount = val;
      working = working.replace(token, " ");
      break;
    }
  }

  const tokens = working
    .toLowerCase()
    .split(/[\s,]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  // Match wallet
  let walletId: string | undefined;
  const consumedIndices = new Set<number>();

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const directWallet = wallets.find(
      (w) => w.name.toLowerCase() === tok || w.name.toLowerCase().includes(tok)
    );
    if (directWallet && tok.length >= 3) {
      walletId = directWallet.id;
      consumedIndices.add(i);
      break;
    }
    for (const alias of WALLET_ALIASES) {
      if (alias.keywords.includes(tok)) {
        const matched = wallets.find((w) =>
          alias.matchNames.some((mn) => w.name.toLowerCase().includes(mn))
        );
        if (matched) {
          walletId = matched.id;
          consumedIndices.add(i);
          break;
        }
      }
    }
    if (walletId) break;
  }

  // Match bucket & sub-bucket
  let bucketId: string | undefined;
  let subBucketId: string | undefined;

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.length < 3) continue;

    const directSub = subBuckets.find((s) =>
      s.name.toLowerCase().split(/\s+/).includes(tok)
    );
    if (directSub) {
      subBucketId = directSub.id;
      bucketId = directSub.bucketId;
      break;
    }

    const directBucket = buckets.find((b) =>
      b.name.toLowerCase().split(/\s+/).includes(tok)
    );
    if (directBucket) {
      bucketId = directBucket.id;
      break;
    }
  }

  if (!bucketId) {
    for (const tok of tokens) {
      for (const hint of CATEGORY_HINTS) {
        if (!hint.keywords.includes(tok)) continue;

        const sub = subBuckets.find((s) =>
          hint.subNames.some((sn) => s.name.toLowerCase().includes(sn))
        );
        if (sub) {
          subBucketId = sub.id;
          bucketId = sub.bucketId;
          break;
        }

        const bkt = buckets.find((b) =>
          hint.bucketNames.some((bn) => b.name.toLowerCase().includes(bn))
        );
        if (bkt) {
          bucketId = bkt.id;
          break;
        }
      }
      if (bucketId) break;
    }
  }

  // Clean note: remove consumed wallet keywords & filler prepositions
  const filler = new Set(["via", "pakai", "pake", "ke", "dari", "at", "for", "di"]);
  const rawWords = working.trim().split(/\s+/).filter(Boolean);
  const noteWords = rawWords.filter((word, idx) => {
    const lw = word.toLowerCase();
    if (consumedIndices.has(idx)) return false;
    if (filler.has(lw) && (idx === 0 || idx === rawWords.length - 1)) return false;
    return true;
  });

  const noteText = (noteWords.length > 0 ? noteWords : rawWords).join(" ").trim();
  const formattedNote =
    noteText.length > 0
      ? noteText.charAt(0).toUpperCase() + noteText.slice(1)
      : "";

  return {
    type: isIncome ? "extra_income" : "expense",
    amount,
    note: formattedNote,
    bucketId,
    subBucketId,
    walletId,
    tags,
  };
}
