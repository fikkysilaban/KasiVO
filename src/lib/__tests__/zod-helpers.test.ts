import { describe, expect, it } from "vitest";
import { quantityString, rupiahString } from "@/lib/zod-helpers";

describe("rupiahString", () => {
  const p = rupiahString();
  it.each([
    ["15000", "15000.00"],
    ["15.000", "15000.00"],
    ["Rp 1.250.000", "1250000.00"],
    ["12500,5", "12500.50"],
    ["12.500,75", "12500.75"],
    ["12500.50", "12500.50"],
    [0, "0.00"],
  ])("parses %s", (input, out) => expect(p.parse(input)).toBe(out));
  it.each(["", "-100", "abc", "1,2,3", "12.5.0", "99999999999999"])("rejects %s", (input) => expect(p.safeParse(input).success).toBe(false));
});

describe("quantityString", () => {
  it("accepts comma decimals and rejects zero unless allowed", () => {
    expect(quantityString().parse("1,5")).toBe("1.500");
    expect(quantityString().safeParse("0").success).toBe(false);
    expect(quantityString("x", { allowZero: true }).parse("0")).toBe("0.000");
  });
});
