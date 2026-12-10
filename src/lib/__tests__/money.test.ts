import { describe, expect, it } from "vitest";
import { assertMoneyRange, formatRupiah, inclusiveTax, money, percentOf, round, roundToUnit, sum } from "../money";

describe("money", () => {
  it("adds without floating-point error", () => {
    expect(sum([0.1, 0.2]).equals(money("0.3"))).toBe(true);
  });
  it("rounds half up to 2 decimals", () => {
    expect(round("1.005").toFixed(2)).toBe("1.01");
    expect(round("1.004").toFixed(2)).toBe("1.00");
  });
  it("computes percentages", () => {
    expect(percentOf(100000, 11).toFixed(2)).toBe("11000.00");
    expect(percentOf(12345, 10).toFixed(2)).toBe("1234.50");
  });
  it("extracts inclusive tax", () => {
    expect(inclusiveTax(111000, 11).toFixed(2)).toBe("11000.00");
    expect(inclusiveTax(50000, 0).toFixed(2)).toBe("0.00");
  });
  it("rounds cash totals to a unit", () => {
    expect(roundToUnit(12450, 100).toFixed(2)).toBe("12500.00");
    expect(roundToUnit(12449, 100).toFixed(2)).toBe("12400.00");
    expect(roundToUnit("12449.50", 0).toFixed(2)).toBe("12449.50");
  });
  it("validates ranges", () => {
    expect(() => assertMoneyRange(-1)).toThrow("tidak boleh negatif");
    expect(() => assertMoneyRange("1.001")).toThrow("2 angka desimal");
    expect(() => assertMoneyRange("10000000000000")).toThrow("terlalu besar");
  });
  it("formats Rupiah", () => {
    expect(formatRupiah(12500)).toBe("Rp 12.500");
    expect(formatRupiah("1500000.5")).toBe("Rp 1.500.000,5");
  });
});
