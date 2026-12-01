import { describe, expect, it } from "vitest";
import {
  DEFAULT_BUCKETS,
  DEFAULT_SUB_BUCKETS,
  DEFAULT_WALLETS,
} from "@/db/seed";
import { parseNaturalExpense } from "../nlp";

describe("parseNaturalExpense", () => {
  it("parses Indonesian shorthand expense with food, wallet, and tags", () => {
    const res = parseNaturalExpense(
      "makan siang warteg 25rb gopay #lunch #work",
      DEFAULT_BUCKETS,
      DEFAULT_SUB_BUCKETS,
      DEFAULT_WALLETS
    );
    expect(res.type).toBe("expense");
    expect(res.amount).toBe(25_000);
    expect(res.bucketId).toBe("b_needs");
    expect(res.subBucketId).toBe("sb_food");
    expect(res.walletId).toBe("w_ewallet");
    expect(res.tags).toEqual(["lunch", "work"]);
    expect(res.note.toLowerCase()).toContain("warteg");
  });

  it("parses coffee/wants and cash wallet", () => {
    const res = parseNaturalExpense(
      "kopi kenangan 22k cash",
      DEFAULT_BUCKETS,
      DEFAULT_SUB_BUCKETS,
      DEFAULT_WALLETS
    );
    expect(res.type).toBe("expense");
    expect(res.amount).toBe(22_000);
    expect(res.bucketId).toBe("b_wants");
    expect(res.subBucketId).toBe("sb_lifestyle");
    expect(res.walletId).toBe("w_cash");
  });

  it("detects extra income entries", () => {
    const res = parseNaturalExpense(
      "bonus freelance 1,5jt bca",
      DEFAULT_BUCKETS,
      DEFAULT_SUB_BUCKETS,
      DEFAULT_WALLETS
    );
    expect(res.type).toBe("extra_income");
    expect(res.amount).toBe(1_500_000);
    expect(res.walletId).toBe("w_bank");
  });
});
