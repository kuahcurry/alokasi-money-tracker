export type ReceiptTransactionType = "expense" | "income" | "wallet_transfer";

export interface ReceiptScanResult {
  amount: number;
  adminFee?: number;
  merchant: string;
  date?: string;
  suggestedKeyword?: string;
  suggestedBucket?: string;
  transactionType?: ReceiptTransactionType;
  sourceBank?: string;
  destinationBank?: string;
  rawText: string;
  engineUsed: "offline" | "gemini";
}

export interface ReceiptScanContext {
  walletNames?: string[];
  bucketNames?: string[];
}

const TOTAL_KEYWORDS_PRIORITY: Array<{ pattern: RegExp; weight: number }> = [
  { pattern: /\bgrand\s*total\b/i, weight: 6 },
  {
    pattern:
      /\btotal\s*(transaksi|pembayaran|bayar|debit|transfer|tagihan|belanja|harga|net)\b/i,
    weight: 6,
  },
  { pattern: /\bamount\s*due\b/i, weight: 6 },
  { pattern: /\bnominal\s*(transaksi|transfer|pembayaran|top\s*up)?\b/i, weight: 5 },
  { pattern: /\bjumlah\s*(transfer|bayar|transaksi|pembayaran)\b/i, weight: 5 },
  { pattern: /\btotal\b/i, weight: 4 },
  { pattern: /\bjumlah\b/i, weight: 3 },
  { pattern: /\b(qris|debit|tunai|cash|gopay|ovo|dana|shopeepay)\b/i, weight: 2 },
  { pattern: /\bsubtotal\b/i, weight: 1 },
];

const IGNORE_LINE_PATTERN =
  /\b(kembali|kembalian|change|hemat|diskon|discount|poin|point|npwp|telp|phone|saldo\s*(akhir|awal|sisa)?|sisa\s*saldo|no\.?\s*ref(erensi)?|id\s*transaksi|no\.?\s*rek(ening)?|rekening|virtual\s*account|kode\s*bayar)\b/i;

const ADMIN_FEE_PATTERN = /\b(biaya\s*(admin|transaksi|layanan)|admin\s*fee)\b/i;

const BANK_ALIAS_GROUPS: Array<{ label: string; aliases: string[] }> = [
  { label: "BRI", aliases: ["bri", "brimo", "bank rakyat indonesia"] },
  { label: "BSI", aliases: ["bsi", "byond", "bsi mobile", "bank syariah indonesia"] },
  { label: "BNI", aliases: ["bni", "wondr", "bni mobile", "bank negara indonesia"] },
  { label: "SeaBank", aliases: ["seabank", "sea bank"] },
  { label: "BCA", aliases: ["bca", "mybca", "bca mobile", "blu", "bank central asia"] },
  { label: "Mandiri", aliases: ["mandiri", "livin", "bank mandiri"] },
  { label: "DANA", aliases: ["dana"] },
  { label: "GoPay", aliases: ["gopay", "go-pay", "gojek"] },
  { label: "OVO", aliases: ["ovo"] },
  { label: "ShopeePay", aliases: ["shopeepay", "spay", "shopee pay"] },
  { label: "LinkAja", aliases: ["linkaja", "link aja"] },
  { label: "Jago", aliases: ["jago", "bank jago"] },
  { label: "CIMB", aliases: ["cimb", "cimb niaga", "octo", "octo mobile"] },
  { label: "Permata", aliases: ["permata", "permatamobile", "permata bank"] },
];

const MONTH_MAP: Record<string, string> = {
  jan: "01",
  januari: "01",
  january: "01",
  feb: "02",
  februari: "02",
  february: "02",
  mar: "03",
  maret: "03",
  march: "03",
  apr: "04",
  april: "04",
  mei: "05",
  may: "05",
  jun: "06",
  juni: "06",
  june: "06",
  jul: "07",
  juli: "07",
  july: "07",
  agu: "08",
  agt: "08",
  agustus: "08",
  aug: "08",
  august: "08",
  sep: "09",
  sept: "09",
  september: "09",
  okt: "10",
  oktober: "10",
  oct: "10",
  october: "10",
  nov: "11",
  november: "11",
  des: "12",
  desember: "12",
  dec: "12",
  december: "12",
};

function matchesAlias(textLower: string, alias: string): boolean {
  if (alias.includes(" ") || alias.includes("-")) {
    return textLower.includes(alias);
  }
  const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, "i").test(textLower);
}

function detectBankBrandInText(text: string): string | undefined {
  const lower = text.toLowerCase();
  for (const group of BANK_ALIAS_GROUPS) {
    if (group.aliases.some((alias) => matchesAlias(lower, alias))) {
      return group.label;
    }
  }
  return undefined;
}

export function matchWalletFromHint(
  bankHint: string | undefined,
  wallets: Array<{ id: string; name: string }>
): string | undefined {
  if (!bankHint || wallets.length === 0) return undefined;
  const hintLower = bankHint.trim().toLowerCase();
  if (!hintLower) return undefined;

  // 1. Direct name match (exact first, then contained)
  const exact = wallets.find((w) => w.name.trim().toLowerCase() === hintLower);
  if (exact) return exact.id;

  const contained = wallets.find((w) => {
    const wLower = w.name.trim().toLowerCase();
    return wLower.includes(hintLower) || hintLower.includes(wLower);
  });
  if (contained) return contained.id;

  // 2. Match via Indonesian bank/e-wallet brand alias groups
  for (const group of BANK_ALIAS_GROUPS) {
    if (group.aliases.some((alias) => matchesAlias(hintLower, alias))) {
      const matchedWallet = wallets.find((w) => {
        const wLower = w.name.toLowerCase();
        return group.aliases.some((alias) => matchesAlias(wLower, alias));
      });
      if (matchedWallet) return matchedWallet.id;
    }
  }

  return undefined;
}

export function matchBucketFromHint(
  bucketHint: string | undefined,
  buckets: Array<{ id: string; name: string }>
): string | undefined {
  if (!bucketHint || buckets.length === 0) return undefined;
  const hintLower = bucketHint.trim().toLowerCase();
  if (!hintLower) return undefined;

  const exact = buckets.find((b) => b.name.trim().toLowerCase() === hintLower);
  if (exact) return exact.id;

  const partial = buckets.find((b) => {
    const bLower = b.name.trim().toLowerCase();
    return bLower.includes(hintLower) || hintLower.includes(bLower);
  });
  if (partial) return partial.id;

  const keywordSets: Array<{ hintTerms: string[]; bucketTerms: string[] }> = [
    { hintTerms: ["food", "makan", "minum", "meal", "kopi", "coffee", "snack"], bucketTerms: ["food", "makan", "kuliner"] },
    { hintTerms: ["save", "saving", "tabung", "invest"], bucketTerms: ["saving", "tabung", "invest"] },
    { hintTerms: ["need", "bill", "kebutuhan", "transport", "listrik", "pulsa", "internet"], bucketTerms: ["need", "kebutuhan", "pokok"] },
    { hintTerms: ["want", "shop", "hiburan", "game", "hangout", "keinginan"], bucketTerms: ["want", "keinginan", "lifestyle"] },
  ];

  for (const set of keywordSets) {
    if (set.hintTerms.some((term) => hintLower.includes(term))) {
      const target = buckets.find((b) => {
        const bLower = b.name.toLowerCase();
        return set.bucketTerms.some((term) => bLower.includes(term));
      });
      if (target) return target.id;
    }
  }

  return undefined;
}

function parseReceiptNumberToken(token: string): number {
  const cleaned = token.replace(/[^\d.,]/g, "");
  if (!cleaned) return 0;

  // Handle decimal cents like 150.000,00 or 45,000.00
  if (/^\d{1,3}(?:\.\d{3})+,\d{2}$/.test(cleaned)) {
    return Number.parseInt(cleaned.split(",")[0].replace(/\./g, ""), 10) || 0;
  }
  if (/^\d{1,3}(?:,\d{3})+\.\d{2}$/.test(cleaned)) {
    return Number.parseInt(cleaned.split(".")[0].replace(/,/g, ""), 10) || 0;
  }

  const digits = cleaned.replace(/[.,]/g, "");
  if (!/^\d+$/.test(digits)) return 0;
  return Number.parseInt(digits, 10) || 0;
}

function extractAmountsFromLine(line: string): number[] {
  // Strip dates, times, masked account numbers, and phone numbers before reading amounts
  const sanitized = line
    .replace(/\b20\d{2}[-/]\d{1,2}[-/]\d{1,2}\b/g, " ")
    .replace(/\b\d{1,2}[-/]\d{1,2}[-/]20\d{2}\b/g, " ")
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, " ")
    .replace(/\*{2,}\d+/g, " ")
    .replace(/\b08\d{7,}\b/g, " ");

  const matches =
    sanitized.match(/(?:rp\.?\s*)?\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{2})?|\d{4,}/gi) ?? [];
  const amounts: number[] = [];
  for (const m of matches) {
    const val = parseReceiptNumberToken(m);
    if (val >= 500 && val <= 100_000_000) {
      amounts.push(val);
    }
  }
  return amounts;
}

function extractDateFromText(rawText: string): string | undefined {
  // YYYY-MM-DD
  const isoMatch = rawText.match(/\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = rawText.match(/\b(\d{1,2})[-/](\d{1,2})[-/](20\d{2})\b/);
  if (dmyMatch) {
    const [, d, m, y] = dmyMatch;
    const monthNum = Number(m);
    const dayNum = Number(d);
    if (monthNum >= 1 && monthNum <= 12 && dayNum >= 1 && dayNum <= 31) {
      return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
    }
  }

  // Named Indonesian/English month: e.g. "01 Des 2026" or "15 November 2026"
  const namedMatch = rawText.match(/\b(\d{1,2})\s+([a-zA-Z]{3,10})\s+(20\d{2})\b/);
  if (namedMatch) {
    const [, d, rawMonth, y] = namedMatch;
    const mappedMonth = MONTH_MAP[rawMonth.toLowerCase()];
    const dayNum = Number(d);
    if (mappedMonth && dayNum >= 1 && dayNum <= 31) {
      return `${y}-${mappedMonth}-${d.padStart(2, "0")}`;
    }
  }

  return undefined;
}

const DIGITAL_BOILERPLATE_PATTERN =
  /^(struk|receipt|nota|invoice|jl\.|jalan|telp|transaksi\s*berhasil|pembayaran\s*berhasil|transfer\s*berhasil|top\s*up\s*berhasil|berhasil|sukses|brimo|bsi\s*mobile|byond|wondr|bni|seabank|mybca|livin|dana|gopay|ovo|shopeepay|qris)$/i;

const RECIPIENT_LABEL_PATTERN =
  /^(nama\s*penerima|penerima|nama\s*merchant|merchant|tujuan|bayar\s*ke|toko)\s*[:\-]?\s*(.*)$/i;

export function extractReceiptFields(
  rawText: string
): Omit<ReceiptScanResult, "engineUsed"> {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Extract explicit source/destination banks and labeled merchant from m-banking lines
  let sourceBank: string | undefined;
  let destinationBank: string | undefined;
  let merchant = "";

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (!sourceBank && /^(dari|sumber\s*dana|rekening\s*asal|metode\s*pembayaran|dibayar\s*dengan)\b/i.test(line)) {
      const candidateText = `${line} ${lines[i + 1] ?? ""}`;
      sourceBank = detectBankBrandInText(candidateText);
    }
    if (!destinationBank && /^(ke|tujuan|bank\s*tujuan|ke\s*rekening)\b/i.test(line)) {
      const candidateText = `${line} ${lines[i + 1] ?? ""}`;
      destinationBank = detectBankBrandInText(candidateText);
    }

    if (!merchant) {
      const mMatch = line.match(RECIPIENT_LABEL_PATTERN);
      if (mMatch) {
        const inlineVal = mMatch[2]?.trim() ?? "";
        const candidate = inlineVal || (lines[i + 1] ?? "").trim();
        if (
          candidate &&
          (candidate.match(/[a-zA-Z]/g) ?? []).length >= 2 &&
          !IGNORE_LINE_PATTERN.test(candidate)
        ) {
          merchant = candidate.replace(/\s+/g, " ").slice(0, 48);
        }
      }
    }
  }

  if (!sourceBank) {
    sourceBank = detectBankBrandInText(lines.slice(0, 6).join(" "));
  }

  // Fallback header line for retail/cafe receipts
  if (!merchant) {
    for (const line of lines.slice(0, 8)) {
      const letters = (line.match(/[a-zA-Z]/g) ?? []).length;
      if (
        letters >= 3 &&
        !DIGITAL_BOILERPLATE_PATTERN.test(line) &&
        !IGNORE_LINE_PATTERN.test(line)
      ) {
        merchant = line.replace(/\s+/g, " ").slice(0, 48);
        break;
      }
    }
  }

  let bestAmount = 0;
  let bestWeight = -1;
  let fallbackMax = 0;
  let adminFee = 0;

  for (const line of lines) {
    if (ADMIN_FEE_PATTERN.test(line)) {
      const feeAmounts = extractAmountsFromLine(line);
      if (feeAmounts.length > 0 && feeAmounts[feeAmounts.length - 1] <= 50_000) {
        adminFee = feeAmounts[feeAmounts.length - 1];
      }
      continue;
    }

    if (IGNORE_LINE_PATTERN.test(line)) continue;
    const amounts = extractAmountsFromLine(line);
    if (amounts.length === 0) continue;

    const lineAmount = amounts[amounts.length - 1];
    if (lineAmount > fallbackMax) fallbackMax = lineAmount;

    for (const rule of TOTAL_KEYWORDS_PRIORITY) {
      if (rule.pattern.test(line)) {
        if (
          rule.weight > bestWeight ||
          (rule.weight === bestWeight && lineAmount >= bestAmount)
        ) {
          bestWeight = rule.weight;
          bestAmount = lineAmount;
        }
        break;
      }
    }
  }

  const amount = bestAmount > 0 ? bestAmount : fallbackMax;
  const date = extractDateFromText(rawText);

  let transactionType: ReceiptTransactionType = "expense";
  if (/\b(dana\s*masuk|uang\s*masuk|terima\s*dana|transfer\s*masuk|incoming)\b/i.test(rawText)) {
    transactionType = "income";
  } else if (/\b(top\s*up|isi\s*saldo)\b/i.test(rawText) && destinationBank) {
    transactionType = "wallet_transfer";
  }

  return {
    amount,
    adminFee: adminFee > 0 ? adminFee : undefined,
    merchant,
    date,
    suggestedKeyword: merchant || undefined,
    transactionType,
    sourceBank,
    destinationBank,
    rawText,
  };
}

export async function scanReceiptOffline(
  dataUrl: string,
  onProgress?: (pct: number) => void
): Promise<ReceiptScanResult> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng", undefined, {
    logger: (m) => {
      if (m.status === "recognizing text" && typeof m.progress === "number") {
        onProgress?.(Math.round(m.progress * 100));
      }
    },
  });

  try {
    const { data } = await worker.recognize(dataUrl);
    const parsed = extractReceiptFields(data.text ?? "");
    return {
      ...parsed,
      engineUsed: "offline",
    };
  } finally {
    await worker.terminate();
  }
}

export async function scanReceiptWithGemini(
  base64: string,
  mimeType: string,
  apiKey: string,
  context?: ReceiptScanContext
): Promise<ReceiptScanResult> {
  const endpoint =
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent";

  const walletHint = context?.walletNames?.length
    ? `User wallets: [${context.walletNames.join(", ")}].`
    : "";
  const bucketHint = context?.bucketNames?.length
    ? `User expense buckets: [${context.bucketNames.join(", ")}].`
    : "";

  const prompt = [
    "Analyze this Indonesian retail, QRIS, m-banking (BRImo/BRI, wondr/BNI, BYOND/BSI, SeaBank, BCA/myBCA, Livin/Mandiri), or e-wallet (DANA, GoPay, OVO, ShopeePay) receipt image.",
    walletHint,
    bucketHint,
    "Return JSON ONLY with keys:",
    '- "transactionType": "expense" (QRIS/merchant/bill/transfer to others), "income" (incoming transfer/allowance received), or "wallet_transfer" (top-up or transfer between user own wallets/banks)',
    '- "amount": integer IDR total paid/transferred (ignore Saldo Akhir, Sisa Saldo, Kembalian, account numbers, and reference IDs)',
    '- "adminFee": integer IDR admin fee if separately shown, else 0',
    '- "merchant": concise clean merchant, recipient, or store name (e.g. "Kopi Tuku", "Indomaret", "Top Up GoPay")',
    '- "sourceBank": sending bank or e-wallet name if visible (prefer exact match from User wallets if applicable, else standard name like BRI, BSI, BNI, SeaBank, BCA, Mandiri, DANA, GoPay, OVO, ShopeePay, or "")',
    '- "destinationBank": receiving bank or e-wallet name if transfer/top-up, else ""',
    '- "date": "YYYY-MM-DD" if visible, else ""',
    '- "suggestedBucket": best matching name from User expense buckets if applicable, else ""',
    '- "categoryHint": short keyword (e.g. food, coffee, transport, shopping, bills, topup, transfer, income, savings)',
  ]
    .filter(Boolean)
    .join(" ");

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey.trim(),
    },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            {
              inline_data: {
                mime_type: mimeType,
                data: base64,
              },
            },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: "application/json",
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`Gemini OCR request failed (${response.status})`);
  }

  const json = (await response.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const raw = json.candidates?.[0]?.content?.parts?.[0]?.text ?? "{}";
  const parsed = JSON.parse(raw) as {
    transactionType?: string;
    amount?: number;
    adminFee?: number;
    merchant?: string;
    sourceBank?: string;
    destinationBank?: string;
    date?: string;
    suggestedBucket?: string;
    categoryHint?: string;
  };

  const txType: ReceiptTransactionType =
    parsed.transactionType === "income" || parsed.transactionType === "wallet_transfer"
      ? parsed.transactionType
      : "expense";

  const adminFee = Math.max(0, Math.round(Number(parsed.adminFee) || 0));

  return {
    amount: Math.max(0, Math.round(Number(parsed.amount) || 0)),
    adminFee: adminFee > 0 ? adminFee : undefined,
    merchant: (parsed.merchant ?? "").trim(),
    date: parsed.date && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date) ? parsed.date : undefined,
    suggestedKeyword: parsed.categoryHint?.trim() || parsed.merchant?.trim() || undefined,
    suggestedBucket: parsed.suggestedBucket?.trim() || undefined,
    transactionType: txType,
    sourceBank: parsed.sourceBank?.trim() || undefined,
    destinationBank: parsed.destinationBank?.trim() || undefined,
    rawText: raw,
    engineUsed: "gemini",
  };
}

export async function scanReceipt(
  image: { dataUrl: string; base64: string; mimeType: string },
  opts: {
    engine: "offline" | "gemini";
    geminiApiKey?: string;
    context?: ReceiptScanContext;
    onProgress?: (pct: number) => void;
  }
): Promise<ReceiptScanResult> {
  if (opts.engine === "gemini" && opts.geminiApiKey?.trim()) {
    try {
      return await scanReceiptWithGemini(
        image.base64,
        image.mimeType,
        opts.geminiApiKey,
        opts.context
      );
    } catch {
      return scanReceiptOffline(image.dataUrl, opts.onProgress);
    }
  }
  return scanReceiptOffline(image.dataUrl, opts.onProgress);
}
