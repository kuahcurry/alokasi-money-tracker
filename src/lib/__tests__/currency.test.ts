import { describe, expect, it } from "vitest";
import { formatIDR, parseIDRInput } from "../currency";

describe("formatIDR", () => {
  it("formats standard IDR amounts with thousand dots", () => {
    expect(formatIDR(1_500_000)).toBe("Rp 1.500.000");
    expect(formatIDR(0)).toBe("Rp 0");
    expect(formatIDR(-25_000)).toBe("-Rp 25.000");
  });

  it("supports signed positive amounts", () => {
    expect(formatIDR(50_000, { signed: true })).toBe("+Rp 50.000");
    expect(formatIDR(-50_000, { signed: true })).toBe("-Rp 50.000");
  });

  it("formats compact IDR amounts", () => {
    expect(formatIDR(1_500_000, { compact: true })).toBe("Rp 1,5 jt");
    expect(formatIDR(999_780, { compact: true })).toBe("Rp 1 jt");
    expect(formatIDR(250_000, { compact: true })).toBe("Rp 250 rb");
    expect(formatIDR(950, { compact: true })).toBe("Rp 950");
  });

  it("masks amounts when privacy blur is active", () => {
    expect(formatIDR(3_000_000, { masked: true })).toBe("Rp ••••••");
  });
});

describe("parseIDRInput", () => {
  it("parses standard and Indonesian shorthand inputs", () => {
    expect(parseIDRInput("250.000")).toBe(250_000);
    expect(parseIDRInput("15k")).toBe(15_000);
    expect(parseIDRInput("25rb")).toBe(25_000);
    expect(parseIDRInput("1.5jt")).toBe(1_500_000);
    expect(parseIDRInput("1,5jt")).toBe(1_500_000);
  });

  it("evaluates simple + and - expressions", () => {
    expect(parseIDRInput("15000+7500")).toBe(22_500);
    expect(parseIDRInput("25rb+10rb-5rb")).toBe(30_000);
    expect(parseIDRInput("")).toBe(0);
  });
});
