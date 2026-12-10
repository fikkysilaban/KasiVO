import Decimal from "decimal.js";

/**
 * All money math in KasiVO goes through this module (NFR-04, SRS section 8).
 * - Values are Rupiah with 2 decimal places, stored as NUMERIC(15,2).
 * - Never use JavaScript `number` for money: 0.1 + 0.2 !== 0.3.
 * - Rounding: ROUND_HALF_UP to 2 decimals for amounts, applied once per computed value.
 */
const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
export type Money = Decimal;
export type MoneyInput = Decimal.Value | { toString(): string };

export const MONEY_SCALE = 2;
export const MAX_MONEY = new D("9999999999999.99"); // fits NUMERIC(15,2)

export function money(value: MoneyInput): Money {
  const d = new D(typeof value === "object" && !(value instanceof Decimal) ? value.toString() : (value as Decimal.Value));
  if (!d.isFinite()) throw new Error("Nilai uang tidak valid");
  return d;
}

export function round(value: MoneyInput): Money {
  return money(value).toDecimalPlaces(MONEY_SCALE, D.ROUND_HALF_UP);
}

export function sum(values: MoneyInput[]): Money {
  return values.reduce<Money>((acc, v) => acc.plus(money(v)), new D(0));
}

/** Percentage of an amount, e.g. pct(100000, 11) = 11000.00 */
export function percentOf(amount: MoneyInput, percent: MoneyInput): Money {
  return round(money(amount).times(money(percent)).dividedBy(100));
}

/** Tax included in a gross price: gross - gross / (1 + rate/100) */
export function inclusiveTax(gross: MoneyInput, ratePercent: MoneyInput): Money {
  const g = money(gross);
  const r = money(ratePercent);
  if (r.isZero()) return new D(0);
  return round(g.minus(g.dividedBy(r.dividedBy(100).plus(1))));
}

/** Round a cash total to a unit (e.g. 100 => nearest Rp 100). unit 0 = no rounding. */
export function roundToUnit(amount: MoneyInput, unit: MoneyInput): Money {
  const u = money(unit);
  if (u.isZero()) return round(amount);
  return round(money(amount).dividedBy(u).toDecimalPlaces(0, D.ROUND_HALF_UP).times(u));
}

export function assertMoneyRange(value: MoneyInput, field = "Nominal"): Money {
  const d = money(value);
  if (d.isNegative()) throw new Error(`${field} tidak boleh negatif`);
  if (d.greaterThan(MAX_MONEY)) throw new Error(`${field} terlalu besar`);
  if (d.decimalPlaces() > MONEY_SCALE) throw new Error(`${field} maksimal 2 angka desimal`);
  return d;
}

const rupiahFormatter = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/** Format for display: "Rp 12.500" (UI only; never parse this back). */
export function formatRupiah(value: MoneyInput): string {
  // Intl needs a number; safe for display because amounts are within 15 significant digits.
  return rupiahFormatter.format(round(value).toNumber()).replace(/ /g, " ");
}
