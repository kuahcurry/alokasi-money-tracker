import { describe, expect, it } from "vitest";
import type { MerchantRule } from "@/db/types";
import { extractLearnableKeyword, matchMerchantRule } from "@/lib/merchantRules";
import { computePatunganSplit } from "@/lib/patungan";

describe("Merchant Auto-Rules", () => {
  const sampleRules: MerchantRule[] = [
    {
      id: "r_kopi",
      keyword: "kopi",
      bucketId: "b_wants",
      walletId: "w_cash",
      hitCount: 2,
      updatedAt: 100,
    },
    {
      id: "r_kopi_kenangan",
      keyword: "kopi kenangan",
      bucketId: "b_wants",
      subBucketId: "sb_coffee",
      walletId: "w_ewallet",
      hitCount: 5,
      updatedAt: 200,
    },
  ];

  it("extracts clean learnable keywords and skips generic/short words", () => {
    expect(extractLearnableKeyword("Kopi Kenangan Mantan")).toBe("kopi kenangan");
    expect(extractLearnableKeyword("  GrabFood!! 25000 ")).toBe("grabfood");
    expect(extractLearnableKeyword("lunch")).toBeNull();
    expect(extractLearnableKeyword("makan")).toBeNull();
    expect(extractLearnableKeyword("a")).toBeNull();
    expect(extractLearnableKeyword("Split 1/4: Makan Malam")).toBeNull();
  });

  it("matches longest keyword rule and breaks ties by hitCount", () => {
    const matched = matchMerchantRule("Beli Kopi Kenangan sore", sampleRules);
    expect(matched?.id).toBe("r_kopi_kenangan");
    expect(matched?.walletId).toBe("w_ewallet");

    const shorter = matchMerchantRule("Es Kopi Susu", sampleRules);
    expect(shorter?.id).toBe("r_kopi");

    expect(matchMerchantRule("Bayar Listrik", sampleRules)).toBeNull();
  });
});

describe("Patungan Split-Bill Calculator", () => {
  it("splits even totals cleanly with zero remainder", () => {
    const split = computePatunganSplit(200_000, 4);
    expect(split.total).toBe(200_000);
    expect(split.people).toBe(4);
    expect(split.myShare).toBe(50_000);
    expect(split.othersShare).toBe(150_000);
    expect(split.perFriend).toBe(50_000);
  });

  it("handles uneven integer IDR totals accurately without losing Rupiah", () => {
    const split = computePatunganSplit(100_000, 3);
    expect(split.myShare + split.othersShare).toBe(100_000);
    expect(split.myShare).toBe(33_333);
    expect(split.othersShare).toBe(66_667);
    expect(split.perFriend).toBe(33_334);
  });

  it("clamps minimum people count to 2", () => {
    const split = computePatunganSplit(50_000, 1);
    expect(split.people).toBe(2);
    expect(split.myShare).toBe(25_000);
    expect(split.othersShare).toBe(25_000);
  });
});
