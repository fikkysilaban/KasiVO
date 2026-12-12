/**
 * Sale totals (POS-04, POS-05, POS-08, POS-09). Pure and shared: the POS screen uses it to display
 * totals, and the server runs the same function on database prices before saving. Client totals
 * are never trusted.
 *
 * Order of calculation:
 * 1. line gross = qty × unit price; line discount (% or Rp, capped at gross); line total = gross − discount
 * 2. subtotal = Σ line totals
 * 3. order discount (% of subtotal or Rp, capped at subtotal), spread over lines pro rata;
 *    then loyalty points redeemed (Rp, capped at what is left), which do not count toward the cashier discount limit
 * 4. service charge = rate × (subtotal − order discount)
 * 5. tax on taxable lines after discount, plus their share of the service charge
 *    - EXCLUSIVE: added on top; INCLUSIVE: already inside the prices, only reported
 * 6. total = subtotal − order discount + service charge (+ tax when exclusive)
 * 7. cash rounding (optional, only when the sale is paid fully in cash); difference kept as roundingAmount
 */
import { money, percentOf, round, roundToUnit, sum, type Money, type MoneyInput } from "@/lib/money";

export type DiscountInput = { type: "PERCENT" | "FIXED"; value: MoneyInput } | null | undefined;
export type CalcLine = { quantity: MoneyInput; unitPrice: MoneyInput; unitCost?: MoneyInput; taxable: boolean; discount?: DiscountInput };
export type CalcSettings = { taxMode: "NONE" | "EXCLUSIVE" | "INCLUSIVE"; taxRate: MoneyInput; serviceChargeRate: MoneyInput; cashRoundingUnit: MoneyInput };

export type CalcResult = {
  lines: { gross: Money; discountAmount: Money; lineTotal: Money; cost: Money }[];
  grossTotal: Money;
  lineDiscountTotal: Money;
  subtotal: Money;
  orderDiscountAmount: Money;
  /** Rupiah value of redeemed loyalty points actually applied (≤ requested). */
  pointsDiscount: Money;
  serviceCharge: Money;
  taxAmount: Money;
  roundingAmount: Money;
  total: Money;
  totalCost: Money;
  /** All discounts as a percentage of gross sales, for the cashier discount limit. */
  discountPercent: Money;
};

function discountAmount(base: Money, d: DiscountInput): Money {
  if (!d) return money(0);
  const v = money(d.value);
  if (v.isNegative()) throw new Error("Diskon tidak boleh negatif");
  if (d.type === "PERCENT") {
    if (v.greaterThan(100)) throw new Error("Diskon maksimal 100%");
    return percentOf(base, v);
  }
  return round(v.greaterThan(base) ? base : v);
}

export function calculateSale(lines: CalcLine[], orderDiscount: DiscountInput, s: CalcSettings, opts: { cashOnly?: boolean; pointsDiscount?: MoneyInput } = {}): CalcResult {
  const calcLines = lines.map((l) => {
    const q = money(l.quantity);
    if (!q.greaterThan(0)) throw new Error("Jumlah harus lebih dari 0");
    const gross = round(q.times(money(l.unitPrice)));
    const disc = discountAmount(gross, l.discount);
    return { gross, discountAmount: disc, lineTotal: gross.minus(disc), cost: round(q.times(money(l.unitCost ?? 0))), taxable: l.taxable };
  });
  const grossTotal = sum(calcLines.map((l) => l.gross));
  const lineDiscountTotal = sum(calcLines.map((l) => l.discountAmount));
  const subtotal = sum(calcLines.map((l) => l.lineTotal));
  const orderDiscountAmount = discountAmount(subtotal, orderDiscount);
  const afterOrder = subtotal.minus(orderDiscountAmount);
  const pointsDiscount = discountAmount(afterOrder, opts.pointsDiscount ? { type: "FIXED", value: opts.pointsDiscount } : null);
  const afterDiscount = afterOrder.minus(pointsDiscount);

  const serviceCharge = percentOf(afterDiscount, s.serviceChargeRate);
  const taxableSubtotal = sum(calcLines.filter((l) => l.taxable).map((l) => l.lineTotal));
  const share = subtotal.isZero() ? money(0) : taxableSubtotal.dividedBy(subtotal);
  const taxBase = afterDiscount.plus(serviceCharge).times(share);
  const rate = money(s.taxRate);
  let taxAmount = money(0);
  if (s.taxMode === "EXCLUSIVE") taxAmount = percentOf(taxBase, rate);
  if (s.taxMode === "INCLUSIVE" && !rate.isZero()) taxAmount = round(taxBase.minus(taxBase.dividedBy(rate.dividedBy(100).plus(1))));

  const beforeRounding = afterDiscount.plus(serviceCharge).plus(s.taxMode === "EXCLUSIVE" ? taxAmount : 0);
  const total = opts.cashOnly ? roundToUnit(beforeRounding, s.cashRoundingUnit) : round(beforeRounding);
  const discountTotal = lineDiscountTotal.plus(orderDiscountAmount);

  return {
    lines: calcLines.map(({ gross, discountAmount, lineTotal, cost }) => ({ gross, discountAmount, lineTotal, cost })),
    grossTotal, lineDiscountTotal, subtotal, orderDiscountAmount, pointsDiscount, serviceCharge, taxAmount,
    roundingAmount: total.minus(round(beforeRounding)),
    total,
    totalCost: sum(calcLines.map((l) => l.cost)),
    discountPercent: grossTotal.isZero() ? money(0) : discountTotal.dividedBy(grossTotal).times(100).toDecimalPlaces(2),
  };
}

export type PaymentInput = { method: "CASH" | "CARD" | "BANK_TRANSFER" | "EWALLET" | "QRIS" | "OTHER"; amount?: MoneyInput; tendered?: MoneyInput | null; reference?: string | null };

/**
 * Settles payments against the total (POS-06..08). Non-cash amounts are exact; at most one cash
 * payment covers the remainder, and change comes only from cash.
 */
export function settlePayments(total: Money, payments: PaymentInput[], opts: { allowPartial?: boolean } = {}) {
  if (!payments.length && !opts.allowPartial) throw new Error("Pilih metode pembayaran");
  const cash = payments.filter((p) => p.method === "CASH");
  if (cash.length > 1) throw new Error("Pembayaran tunai hanya boleh satu kali");
  const nonCash = payments.filter((p) => p.method !== "CASH").map((p) => {
    const amount = round(p.amount ?? 0);
    if (!amount.greaterThan(0)) throw new Error("Nominal pembayaran harus lebih dari 0");
    return { method: p.method, amount, tendered: null as Money | null, reference: p.reference?.trim() || null };
  });
  const nonCashTotal = sum(nonCash.map((p) => p.amount));
  if (nonCashTotal.greaterThan(total)) throw new Error("Pembayaran non-tunai melebihi total belanja");
  const remaining = total.minus(nonCashTotal);
  const result = [...nonCash];
  let change = money(0);
  if (cash.length) {
    // Pay later: an empty cash field means no down payment, never "exact amount".
    const tendered = round(cash[0].tendered ?? cash[0].amount ?? (opts.allowPartial ? 0 : remaining));
    if (tendered.isNegative()) throw new Error("Uang yang diterima tidak valid");
    if (tendered.lessThan(remaining)) {
      if (!opts.allowPartial) throw new Error("Uang yang diterima kurang");
      if (tendered.greaterThan(0)) result.unshift({ method: "CASH", amount: tendered, tendered, reference: null });
    } else {
      change = tendered.minus(remaining);
      if (remaining.greaterThan(0)) result.unshift({ method: "CASH", amount: remaining, tendered, reference: null });
    }
  } else if (remaining.greaterThan(0) && !opts.allowPartial) {
    throw new Error("Pembayaran kurang dari total belanja");
  }
  return { payments: result, amountPaid: sum(result.map((p) => p.amount)).plus(change), change };
}
