import { afterEach, describe, expect, it, vi } from "vitest";
import {
  extractReceiptFields,
  matchBucketFromHint,
  matchWalletFromHint,
  scanReceiptWithGemini,
} from "../ocr";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("extractReceiptFields", () => {
  it("extracts merchant, grand total, and date from Indonesian retail receipt while ignoring change", () => {
    const sample = `
      INDOMARET SUDIRMAN
      JL. JEND SUDIRMAN NO 12
      01/12/2026 14:22
      AIR MINERAL 600ML    4.500
      ROTI TAWAR           18.500
      SUBTOTAL             23.000
      GRAND TOTAL          23.000
      TUNAI                50.000
      KEMBALIAN            27.000
    `;
    const parsed = extractReceiptFields(sample);
    expect(parsed.merchant).toBe("INDOMARET SUDIRMAN");
    expect(parsed.amount).toBe(23_000);
    expect(parsed.date).toBe("2026-12-01");
  });

  it("extracts total bayar from a cafe receipt", () => {
    const sample = `
      KOPI TUKU CIPETE
      2026-11-28
      ES KOPI SUSU TETANGGA  20.000
      DONAT KAMPUNG          12.000
      TOTAL BAYAR            32.000
      QRIS                   32.000
    `;
    const parsed = extractReceiptFields(sample);
    expect(parsed.merchant).toBe("KOPI TUKU CIPETE");
    expect(parsed.amount).toBe(32_000);
    expect(parsed.date).toBe("2026-11-28");
  });

  it("parses BRImo QRIS receipt with Indonesian named month and ignores Saldo Akhir", () => {
    const sample = `
      BRImo
      Transaksi Berhasil
      01 Des 2026 17:15
      Sumber Dana: BRI ****4321
      Merchant: WARUNG NASI UDUK
      Nominal        Rp 28.000,00
      Biaya Admin    Rp 0,00
      Total Bayar    Rp 28.000,00
      Saldo Akhir    Rp 1.850.000,00
    `;
    const parsed = extractReceiptFields(sample);
    expect(parsed.sourceBank).toBe("BRI");
    expect(parsed.merchant).toBe("WARUNG NASI UDUK");
    expect(parsed.amount).toBe(28_000);
    expect(parsed.date).toBe("2026-12-01");
    expect(parsed.transactionType).toBe("expense");
  });

  it("parses BSI BYOND transfer with admin fee and total transaksi", () => {
    const sample = `
      BYOND by BSI
      Transfer Berhasil
      03 Nov 2026
      Dari: BSI Syariah
      Ke: Bank SeaBank
      Penerima: BUDI SANTOSO
      Nominal Transfer  Rp 150.000
      Biaya Admin       Rp 2.500
      Total Transaksi   Rp 152.500
    `;
    const parsed = extractReceiptFields(sample);
    expect(parsed.sourceBank).toBe("BSI");
    expect(parsed.destinationBank).toBe("SeaBank");
    expect(parsed.merchant).toBe("BUDI SANTOSO");
    expect(parsed.amount).toBe(152_500);
    expect(parsed.adminFee).toBe(2_500);
    expect(parsed.date).toBe("2026-11-03");
  });

  it("detects incoming transfer from SeaBank as income", () => {
    const sample = `
      SeaBank
      Dana Masuk Berhasil
      15 Agu 2026
      Total Transaksi  Rp 2.500.000
    `;
    const parsed = extractReceiptFields(sample);
    expect(parsed.sourceBank).toBe("SeaBank");
    expect(parsed.transactionType).toBe("income");
    expect(parsed.amount).toBe(2_500_000);
    expect(parsed.date).toBe("2026-08-15");
  });
});

describe("matchWalletFromHint", () => {
  const wallets = [
    { id: "w_bri", name: "BRI" },
    { id: "w_bsi", name: "BSI Utama" },
    { id: "w_bni", name: "BNI" },
    { id: "w_gopay", name: "GoPay" },
    { id: "w_dana", name: "DANA" },
    { id: "w_seabank", name: "SeaBank" },
  ];

  it("matches Indonesian banking app brands to user wallets", () => {
    expect(matchWalletFromHint("BRImo", wallets)).toBe("w_bri");
    expect(matchWalletFromHint("BYOND by BSI", wallets)).toBe("w_bsi");
    expect(matchWalletFromHint("wondr by BNI", wallets)).toBe("w_bni");
    expect(matchWalletFromHint("SeaBank", wallets)).toBe("w_seabank");
    expect(matchWalletFromHint("GoPay", wallets)).toBe("w_gopay");
    expect(matchWalletFromHint("DANA", wallets)).toBe("w_dana");
  });

  it("returns undefined when no wallet matches", () => {
    expect(matchWalletFromHint("UnknownBank", wallets)).toBeUndefined();
    expect(matchWalletFromHint("", wallets)).toBeUndefined();
  });
});

describe("matchBucketFromHint", () => {
  const buckets = [
    { id: "b_needs", name: "Needs" },
    { id: "b_wants", name: "Wants" },
    { id: "b_savings", name: "Savings" },
    { id: "b_foods", name: "Foods" },
  ];

  it("matches direct and semantic bucket hints", () => {
    expect(matchBucketFromHint("Foods", buckets)).toBe("b_foods");
    expect(matchBucketFromHint("food", buckets)).toBe("b_foods");
    expect(matchBucketFromHint("needs", buckets)).toBe("b_needs");
    expect(matchBucketFromHint("makan siang", buckets)).toBe("b_foods");
  });
});

describe("scanReceiptWithGemini", () => {
  it("parses structured m-banking top-up JSON from Gemini Vision", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      transactionType: "wallet_transfer",
                      amount: 200000,
                      adminFee: 1000,
                      merchant: "Top Up GoPay",
                      sourceBank: "BRImo",
                      destinationBank: "GoPay",
                      date: "2026-12-01",
                      suggestedBucket: "Wants",
                      categoryHint: "topup",
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const res = await scanReceiptWithGemini("ZmFrZQ==", "image/jpeg", "AIza-test", {
      walletNames: ["BRI", "BSI", "GoPay"],
      bucketNames: ["Needs", "Foods", "Wants", "Savings"],
    });

    expect(res.engineUsed).toBe("gemini");
    expect(res.transactionType).toBe("wallet_transfer");
    expect(res.amount).toBe(200_000);
    expect(res.adminFee).toBe(1_000);
    expect(res.sourceBank).toBe("BRImo");
    expect(res.destinationBank).toBe("GoPay");
    expect(res.merchant).toBe("Top Up GoPay");
    expect(res.suggestedBucket).toBe("Wants");
    expect(res.date).toBe("2026-12-01");
  });
});
