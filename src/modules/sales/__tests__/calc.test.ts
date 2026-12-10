import { describe, expect, it } from "vitest";
import { calculateSale, settlePayments } from "../calc";
import { money } from "@/lib/money";

const NO_TAX = { taxMode: "NONE" as const, taxRate: 0, serviceChargeRate: 0, cashRoundingUnit: 0 };
const s = (v: { toFixed(n: number): string }) => v.toFixed(2);

describe("calculateSale", () => {
  it("sums lines with line and order discounts", () => {
    const r = calculateSale(
      [
        { quantity: 2, unitPrice: "18000", unitCost: "7500", taxable: true, discount: { type: "PERCENT", value: 10 } },
        { quantity: "1.5", unitPrice: "12000", taxable: true, discount: { type: "FIXED", value: 1000 } },
      ],
      { type: "FIXED", value: 2000 },
      NO_TAX,
    );
    expect(r.lines.map((l) => s(l.lineTotal))).toEqual(["32400.00", "17000.00"]);
    expect(s(r.subtotal)).toBe("49400.00");
    expect(s(r.total)).toBe("47400.00");
    expect(s(r.totalCost)).toBe("15000.00");
    expect(s(r.discountPercent)).toBe("12.22"); // (3600+1000+2000)/54000
  });

  it("caps fixed discounts at the amount and rejects >100%", () => {
    expect(s(calculateSale([{ quantity: 1, unitPrice: 5000, taxable: true, discount: { type: "FIXED", value: 9000 } }], null, NO_TAX).total)).toBe("0.00");
    expect(() => calculateSale([{ quantity: 1, unitPrice: 5000, taxable: true, discount: { type: "PERCENT", value: 120 } }], null, NO_TAX)).toThrow();
  });

  it("adds exclusive PB1 after service charge", () => {
    const r = calculateSale([{ quantity: 1, unitPrice: 100000, taxable: true }], null, { taxMode: "EXCLUSIVE", taxRate: 10, serviceChargeRate: 5, cashRoundingUnit: 0 });
    expect([s(r.serviceCharge), s(r.taxAmount), s(r.total)]).toEqual(["5000.00", "10500.00", "115500.00"]);
  });

  it("reports inclusive PPN without changing the total, only on taxable lines", () => {
    const r = calculateSale(
      [{ quantity: 1, unitPrice: 111000, taxable: true }, { quantity: 1, unitPrice: 50000, taxable: false }],
      null,
      { taxMode: "INCLUSIVE", taxRate: 11, serviceChargeRate: 0, cashRoundingUnit: 0 },
    );
    expect([s(r.taxAmount), s(r.total)]).toEqual(["11000.00", "161000.00"]);
  });

  it("rounds cash-only totals and keeps the difference", () => {
    const set = { taxMode: "EXCLUSIVE" as const, taxRate: 11, serviceChargeRate: 0, cashRoundingUnit: 100 };
    const r = calculateSale([{ quantity: 1, unitPrice: 12345, taxable: true }], null, set, { cashOnly: true });
    expect([s(r.taxAmount), s(r.total), s(r.roundingAmount)]).toEqual(["1357.95", "13700.00", "-2.95"]);
    expect(s(calculateSale([{ quantity: 1, unitPrice: 12345, taxable: true }], null, set).total)).toBe("13702.95");
  });
});

describe("settlePayments", () => {
  it("computes change from cash", () => {
    const r = settlePayments(money("47400"), [{ method: "CASH", tendered: "50000" }]);
    expect([s(r.change), s(r.payments[0].amount)]).toEqual(["2600.00", "47400.00"]);
  });
  it("splits non-cash and cash", () => {
    const r = settlePayments(money("100000"), [{ method: "QRIS", amount: "60000", reference: "abc" }, { method: "CASH", tendered: "50000" }]);
    expect(r.payments.map((p) => [p.method, s(p.amount)])).toEqual([["CASH", "40000.00"], ["QRIS", "60000.00"]]);
    expect(s(r.change)).toBe("10000.00");
  });
  it("rejects short or excessive payments", () => {
    expect(() => settlePayments(money("10000"), [{ method: "CASH", tendered: "5000" }])).toThrow("kurang");
    expect(() => settlePayments(money("10000"), [{ method: "CARD", amount: "8000" }])).toThrow("kurang dari total");
    expect(() => settlePayments(money("10000"), [{ method: "CARD", amount: "12000" }])).toThrow("melebihi");
  });
});

describe("settlePayments with pay later", () => {
  it("allows no payment at all", () => {
    const r = settlePayments(money("30000"), [], { allowPartial: true });
    expect(r.payments).toEqual([]);
    expect(r.amountPaid.toFixed(2)).toBe("0.00");
  });
  it("records a cash down payment without change", () => {
    const r = settlePayments(money("30000"), [{ method: "CASH", tendered: "10000" }], { allowPartial: true });
    expect(r.payments.map((p) => p.amount.toFixed(0))).toEqual(["10000"]);
    expect(r.change.toFixed(0)).toBe("0");
  });
  it("still gives change when cash covers everything", () => {
    const r = settlePayments(money("30000"), [{ method: "QRIS", amount: "5000" }, { method: "CASH", tendered: "50000" }], { allowPartial: true });
    expect(r.change.toFixed(0)).toBe("25000");
    expect(r.amountPaid.minus(r.change).toFixed(0)).toBe("30000");
  });
  it("treats an empty cash field as no down payment", () => {
    const r = settlePayments(money("30000"), [{ method: "CASH" }], { allowPartial: true });
    expect(r.payments).toEqual([]);
  });
});
