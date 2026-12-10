/**
 * Reports (REP-01..07). Everything is computed in SQL on the server from stored snapshots,
 * by business date in the outlet's timezone (Sale.businessDate, Refund.businessDate).
 * Money comes back as fixed 2-decimal strings.
 */
import "server-only";
import { prisma } from "@/lib/db";
import type { AppContext } from "@/lib/session";
import { money } from "@/lib/money";
import type { Prisma } from "@/generated/prisma/client";

export type ReportRange = { from: string; to: string; outletIds: string[] };
export type Granularity = "day" | "week" | "month";

type Num = Prisma.Decimal | number | string | bigint | null;
const m = (v: Num) => money(v == null ? 0 : typeof v === "bigint" ? v.toString() : v);
const s2 = (v: Num) => m(v).toFixed(2);
const SOLD = `s.status IN ('COMPLETED','PARTIALLY_REFUNDED','REFUNDED')`;

/** Outlets a report may cover: one the user can access, or all of them. */
export function reportOutlets(ctx: AppContext, outlet?: string) {
  if (outlet === "all") return ctx.outlets.map((o) => o.id);
  return [ctx.outlets.some((o) => o.id === outlet) ? outlet! : ctx.activeOutletId];
}

export async function salesSummary(ctx: AppContext, r: ReportRange) {
  const [sales] = await prisma.$queryRawUnsafe<{ n: bigint; total: Num; tax: Num; svc: Num; rounding: Num; cogs: Num; disc: Num; customers: bigint }[]>(`
    SELECT count(*) AS n, sum(s.total) AS total, sum(s."taxAmount") AS tax, sum(s."serviceCharge") AS svc, sum(s."roundingAmount") AS rounding,
           sum(s."totalCost") AS cogs, sum(s."discountAmount") + coalesce((SELECT sum(si."discountAmount") FROM "SaleItem" si JOIN "Sale" s2 ON s2.id = si."saleId"
             WHERE s2."tenantId" = $1 AND s2."outletId" = ANY($2) AND s2."businessDate" BETWEEN $3::date AND $4::date AND s2.status IN ('COMPLETED','PARTIALLY_REFUNDED','REFUNDED')), 0) AS disc,
           count(DISTINCT s."customerId") AS customers
    FROM "Sale" s WHERE s."tenantId" = $1 AND s."outletId" = ANY($2) AND s."businessDate" BETWEEN $3::date AND $4::date AND ${SOLD}`,
    ctx.tenantId, r.outletIds, r.from, r.to);
  const [ref] = await prisma.$queryRawUnsafe<{ n: bigint; amount: Num; tax: Num; cogs: Num }[]>(`
    SELECT count(*) AS n, sum(r.amount) AS amount, sum(r.amount * s."taxAmount" / NULLIF(s.total, 0)) AS tax,
           sum((SELECT sum(ri.quantity * si."unitCost") FROM "RefundItem" ri JOIN "SaleItem" si ON si.id = ri."saleItemId" WHERE ri."refundId" = r.id)) AS cogs
    FROM "Refund" r JOIN "Sale" s ON s.id = r."saleId"
    WHERE r."tenantId" = $1 AND r."outletId" = ANY($2) AND r."businessDate" BETWEEN $3::date AND $4::date`,
    ctx.tenantId, r.outletIds, r.from, r.to);
  const [voids] = await prisma.$queryRawUnsafe<{ n: bigint; total: Num }[]>(`
    SELECT count(*) AS n, sum(total) AS total FROM "Sale" WHERE "tenantId" = $1 AND "outletId" = ANY($2) AND "businessDate" BETWEEN $3::date AND $4::date AND status = 'VOIDED'`,
    ctx.tenantId, r.outletIds, r.from, r.to);
  const [exp] = await prisma.$queryRawUnsafe<{ total: Num }[]>(`
    SELECT sum(amount) AS total FROM "Expense" WHERE "tenantId" = $1 AND "outletId" = ANY($2) AND "deletedAt" IS NULL AND "businessDate" BETWEEN $3::date AND $4::date`,
    ctx.tenantId, r.outletIds, r.from, r.to);
  const [due] = await prisma.$queryRawUnsafe<{ total: Num }[]>(`
    SELECT sum(s.total - s."amountPaid" + s."changeAmount") AS total FROM "Sale" s
    WHERE s."tenantId" = $1 AND s."outletId" = ANY($2) AND s."businessDate" BETWEEN $3::date AND $4::date AND s.status IN ('COMPLETED','PARTIALLY_REFUNDED') AND s."paymentStatus" <> 'PAID'`,
    ctx.tenantId, r.outletIds, r.from, r.to);

  const total = m(sales.total);
  const refunds = m(ref.amount);
  const netSales = total.minus(refunds);
  const tax = m(sales.tax).minus(m(ref.tax)).toDecimalPlaces(2);
  const revenue = netSales.minus(tax).minus(m(sales.rounding));
  const cogs = m(sales.cogs).minus(m(ref.cogs));
  const grossProfit = revenue.minus(cogs);
  const expenses = m(exp.total);
  const netProfit = grossProfit.minus(expenses);
  const n = Number(sales.n);
  return {
    transactions: n,
    customers: Number(sales.customers),
    total: total.toFixed(2),
    discounts: s2(sales.disc),
    refunds: refunds.toFixed(2),
    refundCount: Number(ref.n),
    voids: s2(voids.total),
    voidCount: Number(voids.n),
    netSales: netSales.toFixed(2),
    tax: tax.toFixed(2),
    serviceCharge: s2(sales.svc),
    rounding: s2(sales.rounding),
    revenue: revenue.toFixed(2),
    cogs: cogs.toFixed(2),
    grossProfit: grossProfit.toFixed(2),
    grossMargin: revenue.isZero() ? "0" : grossProfit.dividedBy(revenue).times(100).toFixed(1),
    expenses: expenses.toFixed(2),
    netProfit: netProfit.toFixed(2),
    averageTicket: n ? total.dividedBy(n).toFixed(2) : "0.00",
    receivables: s2(due.total),
  };
}
export type SalesSummary = Awaited<ReturnType<typeof salesSummary>>;

export async function salesTrend(ctx: AppContext, r: ReportRange, g: Granularity) {
  const rows = await prisma.$queryRawUnsafe<{ period: Date; n: bigint; total: Num; cogs: Num; tax: Num; rounding: Num }[]>(`
    SELECT date_trunc('${g}', s."businessDate")::date AS period, count(*) AS n, sum(s.total) AS total, sum(s."totalCost") AS cogs, sum(s."taxAmount") AS tax, sum(s."roundingAmount") AS rounding
    FROM "Sale" s WHERE s."tenantId" = $1 AND s."outletId" = ANY($2) AND s."businessDate" BETWEEN $3::date AND $4::date AND ${SOLD}
    GROUP BY 1 ORDER BY 1`, ctx.tenantId, r.outletIds, r.from, r.to);
  const refunds = await prisma.$queryRawUnsafe<{ period: Date; amount: Num; tax: Num; cogs: Num }[]>(`
    SELECT date_trunc('${g}', r."businessDate")::date AS period, sum(r.amount) AS amount, sum(r.amount * s."taxAmount" / NULLIF(s.total, 0)) AS tax,
           sum((SELECT sum(ri.quantity * si."unitCost") FROM "RefundItem" ri JOIN "SaleItem" si ON si.id = ri."saleItemId" WHERE ri."refundId" = r.id)) AS cogs
    FROM "Refund" r JOIN "Sale" s ON s.id = r."saleId"
    WHERE r."tenantId" = $1 AND r."outletId" = ANY($2) AND r."businessDate" BETWEEN $3::date AND $4::date GROUP BY 1`, ctx.tenantId, r.outletIds, r.from, r.to);
  const expenses = await prisma.$queryRawUnsafe<{ period: Date; amount: Num }[]>(`
    SELECT date_trunc('${g}', "businessDate")::date AS period, sum(amount) AS amount FROM "Expense"
    WHERE "tenantId" = $1 AND "outletId" = ANY($2) AND "deletedAt" IS NULL AND "businessDate" BETWEEN $3::date AND $4::date GROUP BY 1`, ctx.tenantId, r.outletIds, r.from, r.to);
  const key = (d: Date) => d.toISOString().slice(0, 10);
  const refundBy = new Map(refunds.map((x) => [key(x.period), x]));
  const expenseBy = new Map(expenses.map((x) => [key(x.period), m(x.amount)]));
  const periods = [...new Set([...rows.map((x) => key(x.period)), ...refundBy.keys(), ...expenseBy.keys()])].sort();
  const byKey = new Map(rows.map((x) => [key(x.period), x]));
  return periods.map((p) => {
    const x = byKey.get(p);
    const rf = refundBy.get(p);
    const refund = m(rf?.amount ?? 0);
    const total = m(x?.total ?? 0);
    const tax = m(x?.tax ?? 0).minus(m(rf?.tax ?? 0)).toDecimalPlaces(2);
    const revenue = total.minus(refund).minus(tax).minus(m(x?.rounding ?? 0));
    const gross = revenue.minus(m(x?.cogs ?? 0).minus(m(rf?.cogs ?? 0)));
    const expense = expenseBy.get(p) ?? money(0);
    return {
      period: p, transactions: Number(x?.n ?? 0), total: total.toFixed(2), refunds: refund.toFixed(2),
      netSales: total.minus(refund).toFixed(2), grossProfit: gross.toFixed(2), expenses: expense.toFixed(2), netProfit: gross.minus(expense).toFixed(2),
    };
  });
}

/** Per product (variant): quantity net of refunds, revenue after discounts and without tax, COGS, profit. */
export async function salesByProduct(ctx: AppContext, r: ReportRange) {
  const rows = await prisma.$queryRawUnsafe<{ variantId: string; name: string; variantName: string | null; sku: string; category: string | null; qty: Num; revenue: Num; cogs: Num }[]>(`
    SELECT si."variantId", max(si."productName") AS name, max(si."variantName") AS "variantName", max(si.sku) AS sku, max(c.name) AS category,
           sum(si.quantity - si."quantityRefunded") AS qty,
           sum(si."lineTotal" * (s.total - s."taxAmount" - s."serviceCharge" - s."roundingAmount") / NULLIF(s.subtotal, 0) * (si.quantity - si."quantityRefunded") / NULLIF(si.quantity, 0)) AS revenue,
           sum((si.quantity - si."quantityRefunded") * si."unitCost") AS cogs
    FROM "SaleItem" si JOIN "Sale" s ON s.id = si."saleId"
    LEFT JOIN "ProductVariant" v ON v.id = si."variantId" LEFT JOIN "Product" p ON p.id = v."productId" LEFT JOIN "Category" c ON c.id = p."categoryId"
    WHERE s."tenantId" = $1 AND s."outletId" = ANY($2) AND s."businessDate" BETWEEN $3::date AND $4::date AND ${SOLD}
    GROUP BY si."variantId" ORDER BY revenue DESC NULLS LAST`, ctx.tenantId, r.outletIds, r.from, r.to);
  return rows.map((x) => {
    const revenue = m(x.revenue).toDecimalPlaces(2);
    const cogs = m(x.cogs);
    return {
      variantId: x.variantId, name: x.variantName ? `${x.name} (${x.variantName})` : x.name, sku: x.sku, category: x.category ?? "Tanpa kategori",
      quantity: m(x.qty).toString(), revenue: revenue.toFixed(2), cogs: cogs.toFixed(2), profit: revenue.minus(cogs).toFixed(2),
      margin: revenue.isZero() ? "0" : revenue.minus(cogs).dividedBy(revenue).times(100).toFixed(1),
    };
  });
}

export async function salesByCategory(ctx: AppContext, r: ReportRange) {
  const products = await salesByProduct(ctx, r);
  const map = new Map<string, { category: string; quantity: ReturnType<typeof money>; revenue: ReturnType<typeof money>; cogs: ReturnType<typeof money>; products: number }>();
  for (const p of products) {
    const c = map.get(p.category) ?? { category: p.category, quantity: money(0), revenue: money(0), cogs: money(0), products: 0 };
    map.set(p.category, { category: p.category, quantity: c.quantity.plus(p.quantity), revenue: c.revenue.plus(p.revenue), cogs: c.cogs.plus(p.cogs), products: c.products + 1 });
  }
  return [...map.values()].sort((a, b) => b.revenue.comparedTo(a.revenue)).map((c) => ({
    category: c.category, products: c.products, quantity: c.quantity.toString(), revenue: c.revenue.toFixed(2), cogs: c.cogs.toFixed(2),
    profit: c.revenue.minus(c.cogs).toFixed(2), margin: c.revenue.isZero() ? "0" : c.revenue.minus(c.cogs).dividedBy(c.revenue).times(100).toFixed(1),
  }));
}

/** Money received by method in the period (including pay-later settlements), and refunds paid out. */
export async function paymentMethods(ctx: AppContext, r: ReportRange) {
  const pays = await prisma.$queryRawUnsafe<{ method: string; n: bigint; amount: Num }[]>(`
    SELECT p.method, count(*) AS n, sum(p.amount) AS amount FROM "SalePayment" p JOIN "Sale" s ON s.id = p."saleId" JOIN "Outlet" o ON o.id = s."outletId"
    WHERE s."tenantId" = $1 AND s."outletId" = ANY($2) AND s.status <> 'VOIDED' AND p.status = 'SUCCEEDED'
      AND (p."paidAt" AT TIME ZONE o.timezone)::date BETWEEN $3::date AND $4::date
    GROUP BY p.method`, ctx.tenantId, r.outletIds, r.from, r.to);
  const refunds = await prisma.$queryRawUnsafe<{ method: string; amount: Num }[]>(`
    SELECT method, sum(amount) AS amount FROM "Refund" WHERE "tenantId" = $1 AND "outletId" = ANY($2) AND "businessDate" BETWEEN $3::date AND $4::date GROUP BY method`,
    ctx.tenantId, r.outletIds, r.from, r.to);
  const methods = [...new Set([...pays.map((p) => p.method), ...refunds.map((x) => x.method)])];
  return methods.map((method) => {
    const p = pays.find((x) => x.method === method);
    const out = m(refunds.find((x) => x.method === method)?.amount ?? 0);
    return { method, count: Number(p?.n ?? 0), received: s2(p?.amount ?? 0), refunded: out.toFixed(2), net: m(p?.amount ?? 0).minus(out).toFixed(2) };
  }).sort((a, b) => Number(b.net) - Number(a.net));
}

export async function salesByCashier(ctx: AppContext, r: ReportRange) {
  const rows = await prisma.$queryRawUnsafe<{ cashierId: string; name: string; n: bigint; total: Num; voids: bigint; discounts: Num }[]>(`
    SELECT s."cashierId", u.name, count(*) FILTER (WHERE ${SOLD}) AS n, sum(s.total) FILTER (WHERE ${SOLD}) AS total,
           count(*) FILTER (WHERE s.status = 'VOIDED') AS voids, sum(s."discountAmount") FILTER (WHERE ${SOLD}) AS discounts
    FROM "Sale" s JOIN "Membership" mb ON mb.id = s."cashierId" JOIN "user" u ON u.id = mb."userId"
    WHERE s."tenantId" = $1 AND s."outletId" = ANY($2) AND s."businessDate" BETWEEN $3::date AND $4::date AND s.status <> 'OPEN'
    GROUP BY s."cashierId", u.name ORDER BY total DESC NULLS LAST`, ctx.tenantId, r.outletIds, r.from, r.to);
  return rows.map((x) => ({ cashierId: x.cashierId, name: x.name, transactions: Number(x.n), total: s2(x.total), voids: Number(x.voids), orderDiscounts: s2(x.discounts) }));
}

export async function shiftReport(ctx: AppContext, r: ReportRange) {
  const rows = await prisma.$queryRawUnsafe<{ id: string; name: string; outlet: string; timezone: string; openedAt: Date; closedAt: Date | null; status: string; openingCash: Num; expectedCash: Num; countedCash: Num; difference: Num }[]>(`
    SELECT sh.id, u.name, o.name AS outlet, o.timezone, sh."openedAt", sh."closedAt", sh.status, sh."openingCash", sh."expectedCash", sh."countedCash", sh.difference
    FROM "CashierShift" sh JOIN "Membership" mb ON mb.id = sh."cashierId" JOIN "user" u ON u.id = mb."userId" JOIN "Outlet" o ON o.id = sh."outletId"
    WHERE sh."tenantId" = $1 AND sh."outletId" = ANY($2) AND (sh."openedAt" AT TIME ZONE o.timezone)::date BETWEEN $3::date AND $4::date
    ORDER BY sh."openedAt" DESC LIMIT 500`, ctx.tenantId, r.outletIds, r.from, r.to);
  return rows.map((x) => ({
    id: x.id, cashier: x.name, outlet: x.outlet, timezone: x.timezone, openedAt: x.openedAt, closedAt: x.closedAt, status: x.status,
    openingCash: s2(x.openingCash), expectedCash: x.expectedCash == null ? null : s2(x.expectedCash), countedCash: x.countedCash == null ? null : s2(x.countedCash),
    difference: x.difference == null ? null : s2(x.difference),
  }));
}

/** Stock snapshot now (not range based): quantity, cost value and retail value. */
export async function stockReport(ctx: AppContext, outletIds: string[]) {
  const rows = await prisma.$queryRawUnsafe<{ name: string; variantName: string | null; sku: string; unit: string; category: string | null; qty: Num; reorder: Num; cost: Num; price: Num }[]>(`
    SELECT p.name, v.name AS "variantName", v.sku, p.unit, c.name AS category, coalesce(sum(sl.quantity), 0) AS qty, coalesce(max(sl."reorderPoint"), 0) AS reorder, v."costPrice" AS cost, v."sellingPrice" AS price
    FROM "ProductVariant" v JOIN "Product" p ON p.id = v."productId" LEFT JOIN "Category" c ON c.id = p."categoryId"
    LEFT JOIN "StockLevel" sl ON sl."variantId" = v.id AND sl."outletId" = ANY($2)
    WHERE v."tenantId" = $1 AND v."deletedAt" IS NULL AND p."deletedAt" IS NULL AND p."trackStock" AND p.status <> 'ARCHIVED'
    GROUP BY v.id, p.name, v.name, v.sku, p.unit, c.name ORDER BY p.name, v.name NULLS FIRST`, ctx.tenantId, outletIds);
  const items = rows.map((x) => {
    const qty = m(x.qty);
    const positive = qty.isNegative() ? money(0) : qty;
    return {
      name: x.variantName ? `${x.name} (${x.variantName})` : x.name, sku: x.sku, unit: x.unit, category: x.category ?? "Tanpa kategori",
      quantity: qty.toString(), reorderPoint: m(x.reorder).toString(), low: m(x.reorder).greaterThan(0) && qty.lessThanOrEqualTo(m(x.reorder)),
      costPrice: s2(x.cost), costValue: positive.times(m(x.cost)).toFixed(2), retailValue: positive.times(m(x.price)).toFixed(2),
    };
  });
  return {
    items,
    costValue: items.reduce((a, i) => a.plus(i.costValue), money(0)).toFixed(2),
    retailValue: items.reduce((a, i) => a.plus(i.retailValue), money(0)).toFixed(2),
    lowCount: items.filter((i) => i.low).length,
    outCount: items.filter((i) => !m(i.quantity).greaterThan(0)).length,
  };
}

export async function expensesByCategory(ctx: AppContext, r: ReportRange) {
  const rows = await prisma.$queryRawUnsafe<{ name: string; n: bigint; total: Num }[]>(`
    SELECT c.name, count(*) AS n, sum(e.amount) AS total FROM "Expense" e JOIN "ExpenseCategory" c ON c.id = e."categoryId"
    WHERE e."tenantId" = $1 AND e."outletId" = ANY($2) AND e."deletedAt" IS NULL AND e."businessDate" BETWEEN $3::date AND $4::date
    GROUP BY c.name ORDER BY total DESC`, ctx.tenantId, r.outletIds, r.from, r.to);
  return rows.map((x) => ({ category: x.name, count: Number(x.n), total: s2(x.total) }));
}
