import { describe, expect, it } from "vitest";
import { extractReceiptFields } from "../ocr";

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
});
