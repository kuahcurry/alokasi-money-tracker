import { describe, expect, it } from "vitest";
import { DEFAULT_FX_RATES } from "@/db/seed";
import { convertToIDR } from "../currency";
import { generateSalt, hashPin, verifyPin } from "../security";

describe("PIN hashing & verification", () => {
  it("hashes and verifies matching PIN while rejecting wrong PINs", async () => {
    const salt = generateSalt();
    const hash = await hashPin("123456", salt);
    expect(hash).toBeTruthy();
    expect(await verifyPin("123456", salt, hash)).toBe(true);
    expect(await verifyPin("654321", salt, hash)).toBe(false);
  });
});

describe("convertToIDR", () => {
  it("converts foreign currencies to integer IDR", () => {
    expect(convertToIDR(10, "USD", DEFAULT_FX_RATES)).toBe(162_000);
    expect(convertToIDR(12.5, "SGD", DEFAULT_FX_RATES)).toBe(150_000);
    expect(convertToIDR(50_000, "IDR", DEFAULT_FX_RATES)).toBe(50_000);
  });
});
