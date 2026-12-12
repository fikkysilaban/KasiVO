import { describe, expect, it } from "vitest";
import { barcodeSvg, isEan13 } from "../barcode";

describe("barcode labels", () => {
  it("detects valid EAN-13", () => {
    expect(isEan13("8991234567899")).toBe(false);
    expect(isEan13("4006381333931")).toBe(true);
    expect(isEan13("KOPI-250")).toBe(false);
  });
  it("renders SVG for EAN-13 and Code 128", () => {
    expect(barcodeSvg("4006381333931")).toMatch(/^<svg/);
    expect(barcodeSvg("KOPI-250")).toMatch(/^<svg/);
  });
});
