import type { Bucket, SubBucket, Wallet, WalletCategory } from "@/db/types";
import { parseIDRInput } from "./currency";

export interface ParsedNaturalEntry {
  type: "expense" | "extra_income" | "wallet_transfer";
  amount: number;
  note: string;
  bucketId?: string;
  subBucketId?: string;
  walletId?: string;
  toWalletId?: string;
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

// Specific brand aliases first so "brimo" matches BRI and "sopay" matches ShopeePay
// before falling back to generic "bank" / "ewallet" names or categories.
const WALLET_ALIASES: Array<{
  keywords: string[];
  matchNames: string[];
  fallbackCategory?: WalletCategory;
  fallbackNames?: string[];
}> = [
  {
    keywords: ["brimo", "bri"],
    matchNames: ["brimo", "bri"],
    fallbackCategory: "bank",
    fallbackNames: ["bank", "debit"],
  },
  {
    keywords: ["bca", "mybca", "xpresi", "blu"],
    matchNames: ["bca", "blu"],
    fallbackCategory: "bank",
    fallbackNames: ["bank", "debit"],
  },
  {
    keywords: ["mandiri", "livin"],
    matchNames: ["mandiri", "livin"],
    fallbackCategory: "bank",
    fallbackNames: ["bank", "debit"],
  },
  {
    keywords: ["bni", "wondr"],
    matchNames: ["bni", "wondr"],
    fallbackCategory: "bank",
    fallbackNames: ["bank", "debit"],
  },
  {
    keywords: ["bsi", "byond"],
    matchNames: ["bsi", "byond"],
    fallbackCategory: "bank",
    fallbackNames: ["bank", "debit"],
  },
  {
    keywords: ["seabank", "sea"],
    matchNames: ["seabank", "sea bank"],
    fallbackCategory: "bank",
    fallbackNames: ["bank", "debit"],
  },
  {
    keywords: ["jago"],
    matchNames: ["jago"],
    fallbackCategory: "bank",
    fallbackNames: ["bank", "debit"],
  },
  {
    keywords: ["sopay", "spay", "shopeepay", "shopee"],
    matchNames: ["shopeepay", "shopee", "spay"],
    fallbackCategory: "ewallet",
    fallbackNames: ["e-wallet", "ewallet"],
  },
  {
    keywords: ["gopay", "gojek"],
    matchNames: ["gopay"],
    fallbackCategory: "ewallet",
    fallbackNames: ["e-wallet", "ewallet"],
  },
  {
    keywords: ["dana"],
    matchNames: ["dana"],
    fallbackCategory: "ewallet",
    fallbackNames: ["e-wallet", "ewallet"],
  },
  {
    keywords: ["ovo"],
    matchNames: ["ovo"],
    fallbackCategory: "ewallet",
    fallbackNames: ["e-wallet", "ewallet"],
  },
  {
    keywords: ["linkaja"],
    matchNames: ["linkaja", "link aja"],
    fallbackCategory: "ewallet",
    fallbackNames: ["e-wallet", "ewallet"],
  },
  {
    keywords: ["spaylater", "paylater", "kredivo"],
    matchNames: ["spaylater", "paylater", "kredivo"],
    fallbackCategory: "paylater",
    fallbackNames: ["paylater"],
  },
  {
    keywords: ["cash", "tunai", "dompet", "uang"],
    matchNames: ["cash", "tunai"],
    fallbackCategory: "cash",
    fallbackNames: ["cash", "tunai"],
  },
  {
    keywords: ["bank", "debit", "transfer"],
    matchNames: [
      "bank",
      "debit",
      "bca",
      "bri",
      "bni",
      "mandiri",
      "seabank",
      "jago",
      "bsi",
    ],
  },
  {
    keywords: ["ewallet", "e-wallet", "qris"],
    matchNames: ["e-wallet", "ewallet", "gopay", "ovo", "dana", "shopeepay"],
  },
];

// Explicit selector words that should be stripped from `note` when other words remain
const EXPLICIT_CATEGORY_SELECTORS = new Set([
  "makan",
  "makanan",
  "food",
  "foods",
  "needs",
  "kebutuhan",
  "wants",
  "keinginan",
  "snack",
  "snacks",
  "jajan",
  "jajanan",
  "cemilan",
  "camilan",
  "transport",
  "transportasi",
  "entertainment",
  "hiburan",
  "saving",
  "savings",
  "tabungan",
  "nabung",
]);

const CATEGORY_HINTS: Array<{
  keywords: string[];
  subNames: string[];
  bucketNames: string[];
}> = [
  {
    keywords: [
      "makan",
      "makanan",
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
      "foods",
      "grocery",
      "groceries",
      "belanja",
      "indomaret",
      "alfamart",
      "needs",
      "kebutuhan",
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
      "transportasi",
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
      "jajanan",
      "snack",
      "snacks",
      "pentol",
      "cilok",
      "gorengan",
      "cemilan",
      "camilan",
      "minum",
      "minuman",
      "es",
      "teh",
      "roti",
      "starbucks",
      "kenangan",
      "fore",
      "tuku",
      "wants",
      "keinginan",
      "nongkrong",
      "hangout",
    ],
    subNames: ["coffee", "snack", "snacks", "dining", "lifestyle", "jajan"],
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
      "hiburan",
    ],
    subNames: ["entertainment", "hiburan"],
    bucketNames: ["wants", "keinginan"],
  },
  {
    keywords: [
      "nabung",
      "saving",
      "savings",
      "tabungan",
      "darurat",
      "emergency",
      "invest",
    ],
    subNames: ["emergency", "saving"],
    bucketNames: ["savings", "saving", "tabungan"],
  },
];

const AMOUNT_REGEX =
  /(?:rp\s*)?\d+(?:[.,]\d{1,3})*(?:\s*(?:juta|ribu|rebu|jt|rb|k))?\b/gi;

function findWalletForToken(tok: string, wallets: Wallet[]): Wallet | undefined {
  if (tok.length < 3) return undefined;

  // 1. Exact name match
  const exact = wallets.find((w) => w.name.toLowerCase() === tok);
  if (exact) return exact;

  // 2. Specific brand alias matchNames
  const alias = WALLET_ALIASES.find((a) => a.keywords.includes(tok));
  if (alias) {
    const matched = wallets.find((w) =>
      alias.matchNames.some((mn) => w.name.toLowerCase().includes(mn))
    );
    if (matched) return matched;
  }

  // 3. Direct substring match
  const substr = wallets.find((w) => w.name.toLowerCase().includes(tok));
  if (substr) return substr;

  // 4. Generic alias fallback (name or category)
  if (alias) {
    return wallets.find(
      (w) =>
        (alias.fallbackNames?.some((fn) => w.name.toLowerCase().includes(fn)) ??
          false) ||
        (alias.fallbackCategory !== undefined &&
          w.category === alias.fallbackCategory)
    );
  }

  return undefined;
}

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

  // Extract amount (supports "15 ribu", "15k", "15rb", "1.5 juta", "Rp 25.000")
  let amount = 0;
  const amountMatches = [...working.matchAll(AMOUNT_REGEX)];
  for (const match of amountMatches) {
    const token = match[0];
    const hasMultiplier = /(?:juta|ribu|rebu|jt|rb|k)$/i.test(token.trim());
    const hasRp = /^rp/i.test(token.trim());
    const val = parseIDRInput(token);
    if (val > 0 && (hasMultiplier || hasRp || val >= 500)) {
      amount = val;
      working = working.replace(token, " ");
      break;
    }
  }

  const rawWords = working
    .trim()
    .split(/[\s,]+/)
    .map((w) => w.trim())
    .filter(Boolean);
  const tokens = rawWords.map((w) => w.toLowerCase());

  const consumedWalletIndices = new Set<number>();
  const matchedWallets: Array<{ wallet: Wallet; index: number }> = [];

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    // Handle slash-separated alternative words gracefully (ignore punctuation)
    const cleanTok = tok.replace(/[^a-z0-9-]/g, "");
    const found = findWalletForToken(cleanTok, wallets);
    if (found) {
      if (!matchedWallets.some((m) => m.wallet.id === found.id)) {
        matchedWallets.push({ wallet: found, index: i });
      }
      consumedWalletIndices.add(i);
      if (matchedWallets.length >= 2) break;
    }
  }

  const hasTransferConnector = tokens.some(
    (tok) => tok === "ke" || tok === "to" || tok === "->"
  );
  const isTransfer =
    !isIncome &&
    hasTransferConnector &&
    matchedWallets.length >= 2 &&
    matchedWallets[0].wallet.id !== matchedWallets[1].wallet.id;

  const walletId = matchedWallets[0]?.wallet.id;
  const toWalletId = isTransfer ? matchedWallets[1]?.wallet.id : undefined;

  // Match bucket & sub-bucket (track explicit selector word indices)
  let bucketId: string | undefined;
  let subBucketId: string | undefined;
  const consumedCategoryIndices = new Set<number>();

  // Pass 1: Direct exact match against user's bucket/sub-bucket names
  for (let i = 0; i < tokens.length; i++) {
    if (consumedWalletIndices.has(i)) continue;
    const tok = tokens[i].replace(/[^a-z0-9-]/g, "");
    if (tok.length < 3) continue;

    const directSub = subBuckets.find((s) =>
      s.name.toLowerCase().split(/\s+/).includes(tok)
    );
    if (directSub) {
      subBucketId = directSub.id;
      bucketId = directSub.bucketId;
      consumedCategoryIndices.add(i);
      break;
    }

    const directBucket = buckets.find((b) =>
      b.name.toLowerCase().split(/\s+/).includes(tok)
    );
    if (directBucket) {
      bucketId = directBucket.id;
      consumedCategoryIndices.add(i);
      break;
    }
  }

  // Pass 2: Check trailing/explicit category keywords first so
  // "15 ribu Pentol Brimo Makan" picks Makan (Food/Needs) over Pentol (Snack/Wants).
  if (!bucketId) {
    for (let i = tokens.length - 1; i >= 0; i--) {
      if (consumedWalletIndices.has(i)) continue;
      const tok = tokens[i].replace(/[^a-z0-9-]/g, "");
      if (!EXPLICIT_CATEGORY_SELECTORS.has(tok)) continue;

      for (const hint of CATEGORY_HINTS) {
        if (!hint.keywords.includes(tok)) continue;

        const sub = subBuckets.find((s) =>
          hint.subNames.some((sn) => s.name.toLowerCase().includes(sn))
        );
        if (sub) {
          subBucketId = sub.id;
          bucketId = sub.bucketId;
          consumedCategoryIndices.add(i);
          break;
        }

        const bkt = buckets.find((b) =>
          hint.bucketNames.some((bn) => b.name.toLowerCase().includes(bn))
        );
        if (bkt) {
          bucketId = bkt.id;
          consumedCategoryIndices.add(i);
          break;
        }
      }
      if (bucketId) break;
    }
  }

  // Pass 3: Fall back to any matching food/coffee/transport keyword inside the note
  if (!bucketId) {
    for (let i = 0; i < tokens.length; i++) {
      if (consumedWalletIndices.has(i)) continue;
      const tok = tokens[i].replace(/[^a-z0-9-]/g, "");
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

  // Clean note: remove consumed wallet & filler tokens, plus explicit category
  // selector words when at least one descriptive word remains.
  const filler = new Set(["via", "pakai", "pake", "ke", "dari", "at", "for", "di", "to", "transfer"]);
  const withoutWallets = rawWords.filter((_, idx) => !consumedWalletIndices.has(idx));
  const withoutCategorySelectors = rawWords.filter(
    (_, idx) =>
      !consumedWalletIndices.has(idx) &&
      !consumedCategoryIndices.has(idx) &&
      !filler.has(tokens[idx])
  );

  let noteWords: string[];
  if (withoutCategorySelectors.length > 0) {
    noteWords = withoutCategorySelectors;
  } else {
    noteWords = withoutWallets.filter(
      (word, idx) =>
        !(filler.has(word.toLowerCase()) && (idx === 0 || idx === withoutWallets.length - 1))
    );
  }

  const noteText = noteWords.join(" ").trim();
  const formattedNote =
    noteText.length > 0
      ? noteText.charAt(0).toUpperCase() + noteText.slice(1)
      : "";

  return {
    type: isTransfer ? "wallet_transfer" : isIncome ? "extra_income" : "expense",
    amount,
    note: formattedNote,
    bucketId: isTransfer ? undefined : bucketId,
    subBucketId: isTransfer ? undefined : subBucketId,
    walletId,
    toWalletId,
    tags,
  };
}
