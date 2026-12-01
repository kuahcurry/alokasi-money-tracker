export interface ReceiptScanResult {
  amount: number;
  merchant: string;
  date?: string;
  suggestedKeyword?: string;
  rawText: string;
  engineUsed: "offline" | "gemini";
}

const TOTAL_KEYWORDS_PRIORITY: Array<{ pattern: RegExp; weight: number }> = [
  { pattern: /\bgrand\s*total\b/i, weight: 5 },
  { pattern: /\btotal\s*(bayar|pembayaran|belanja|tagihan|harga|net)\b/i, weight: 5 },
  { pattern: /\bamount\s*due\b/i, weight: 5 },
  { pattern: /\btotal\b/i, weight: 4 },
  { pattern: /\bjumlah\b/i, weight: 3 },
  { pattern: /\b(qris|debit|tunai|cash|gopay|ovo|dana)\b/i, weight: 2 },
  { pattern: /\bsubtotal\b/i, weight: 1 },
];

const IGNORE_LINE_PATTERN = /\b(kembali|kembalian|change|hemat|diskon|discount|poin|point|npwp|telp|phone)\b/i;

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
  const matches = line.match(/(?:rp\.?\s*)?\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{2})?|\d{4,}/gi) ?? [];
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

  return undefined;
}

export function extractReceiptFields(
  rawText: string
): Omit<ReceiptScanResult, "engineUsed"> {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Pick cleanest header line for merchant
  let merchant = "";
  for (const line of lines.slice(0, 6)) {
    const letters = (line.match(/[a-zA-Z]/g) ?? []).length;
    if (letters >= 3 && !/^(struk|receipt|nota|invoice|jl\.|jalan|telp)/i.test(line)) {
      merchant = line.replace(/\s+/g, " ").slice(0, 48);
      break;
    }
  }

  let bestAmount = 0;
  let bestWeight = -1;
  let fallbackMax = 0;

  for (const line of lines) {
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

  return {
    amount,
    merchant,
    date,
    suggestedKeyword: merchant || undefined,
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
  apiKey: string
): Promise<ReceiptScanResult> {
  const endpoint =
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent";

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
            {
              text: 'Extract receipt fields from this image as JSON with keys: "amount" (integer IDR total paid, ignoring change/kembalian), "merchant" (store/restaurant name), "date" (YYYY-MM-DD if visible or empty string), "categoryHint" (short keyword like food, coffee, transport, shopping).',
            },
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
    amount?: number;
    merchant?: string;
    date?: string;
    categoryHint?: string;
  };

  return {
    amount: Math.max(0, Math.round(Number(parsed.amount) || 0)),
    merchant: (parsed.merchant ?? "").trim(),
    date: parsed.date && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date) ? parsed.date : undefined,
    suggestedKeyword: parsed.categoryHint || parsed.merchant || undefined,
    rawText: raw,
    engineUsed: "gemini",
  };
}

export async function scanReceipt(
  image: { dataUrl: string; base64: string; mimeType: string },
  opts: {
    engine: "offline" | "gemini";
    geminiApiKey?: string;
    onProgress?: (pct: number) => void;
  }
): Promise<ReceiptScanResult> {
  if (opts.engine === "gemini" && opts.geminiApiKey?.trim()) {
    try {
      return await scanReceiptWithGemini(
        image.base64,
        image.mimeType,
        opts.geminiApiKey
      );
    } catch {
      return scanReceiptOffline(image.dataUrl, opts.onProgress);
    }
  }
  return scanReceiptOffline(image.dataUrl, opts.onProgress);
}
