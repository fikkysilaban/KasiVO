import "server-only";
import { tenantDb } from "@/lib/tenant-db";
import { money, sum } from "@/lib/money";
import { businessDate } from "@/lib/time";
import type { AppContext } from "@/lib/session";
import { salesSummary } from "@/modules/reports/queries";

const iso = (d: Date) => d.toISOString().slice(0, 10);
const shift = (d: Date, days: number) => new Date(d.getTime() + days * 86_400_000);

/** Percentage change vs the previous period; null when there is nothing to compare with. */
function change(cur: string | number, prev: string | number) {
  const c = money(cur), p = money(prev);
  if (p.isZero()) return c.isZero() ? "0.0" : null;
  return c.minus(p).dividedBy(p.abs()).times(100).toFixed(1);
}

const SOLD = ["COMPLETED", "PARTIALLY_REFUNDED", "REFUNDED"] as const;

/**
 * Dashboard KPIs from real database rows (DASH-01..06). Nothing here is mocked:
 * a new business sees zeros and empty states until it records sales in Phase 2.
 */
export async function getDashboard(ctx: AppContext, days = 7) {
  const db = tenantDb(ctx.tenantId);
  const outlet = ctx.outlets.find((o) => o.id === ctx.activeOutletId)!;
  const today = businessDate(new Date(), outlet.timezone);
  const from = new Date(today);
  from.setUTCDate(from.getUTCDate() - (days - 1));

  const one = (d: Date) => ({ from: iso(d), to: iso(d), outletIds: [outlet.id] });
  const [todayS, yesterdayS, weekS, prevWeekS, trendRows, topRows, lowStock, recent] = await Promise.all([
    salesSummary(ctx, one(today)),
    salesSummary(ctx, one(shift(today, -1))),
    salesSummary(ctx, { from: iso(from), to: iso(today), outletIds: [outlet.id] }),
    salesSummary(ctx, { from: iso(shift(from, -days)), to: iso(shift(from, -1)), outletIds: [outlet.id] }),
    db.sale.groupBy({
      by: ["businessDate"],
      where: { outletId: outlet.id, businessDate: { gte: from, lte: today }, status: { in: [...SOLD] } },
      _sum: { total: true },
      _count: { _all: true },
    }),
    db.sale.findMany({
      where: { outletId: outlet.id, businessDate: { gte: from, lte: today }, status: { in: [...SOLD] } },
      select: { items: { select: { productName: true, variantName: true, quantity: true, quantityRefunded: true, lineTotal: true } } },
    }),
    db.stockLevel.findMany({
      where: { outletId: outlet.id, reorderPoint: { gt: 0 } },
      select: { quantity: true, reorderPoint: true, variant: { select: { sku: true, name: true, product: { select: { name: true } } } } },
      orderBy: { quantity: "asc" },
      take: 50,
    }),
    db.sale.findMany({
      where: { outletId: outlet.id, status: { not: "OPEN" } },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, number: true, total: true, status: true, paymentStatus: true, createdAt: true, cashier: { select: { user: { select: { name: true } } } } },
    }),
  ]);


  // Trend: one point per day, including days with no sales.
  const byDay = new Map(trendRows.map((r) => [r.businessDate.toISOString().slice(0, 10), r]));
  const trend = Array.from({ length: days }, (_, i) => {
    const d = new Date(from);
    d.setUTCDate(d.getUTCDate() + i);
    const key = d.toISOString().slice(0, 10);
    const row = byDay.get(key);
    return { date: key, total: money(row?._sum.total ?? 0).toFixed(2), transactions: row?._count._all ?? 0 };
  });

  const products = new Map<string, { name: string; qty: ReturnType<typeof money>; revenue: ReturnType<typeof money> }>();
  for (const sale of topRows)
    for (const it of sale.items) {
      const name = it.variantName ? `${it.productName} (${it.variantName})` : it.productName;
      const cur = products.get(name) ?? { name, qty: money(0), revenue: money(0) };
      cur.qty = cur.qty.plus(money(it.quantity).minus(money(it.quantityRefunded)));
      cur.revenue = cur.revenue.plus(money(it.lineTotal));
      products.set(name, cur);
    }
  const topProducts = [...products.values()]
    .sort((a, b) => b.qty.comparedTo(a.qty))
    .slice(0, 5)
    .map((p) => ({ name: p.name, qty: p.qty.toString(), revenue: p.revenue.toFixed(2) }));

  const lowStockItems = lowStock
    .filter((s) => money(s.quantity).lessThanOrEqualTo(money(s.reorderPoint)))
    .slice(0, 8)
    .map((s) => ({
      name: s.variant.name ? `${s.variant.product.name} (${s.variant.name})` : s.variant.product.name,
      sku: s.variant.sku,
      quantity: s.quantity.toString(),
      reorderPoint: s.reorderPoint.toString(),
    }));

  // Multi-outlet: today's net sales per outlet the member can see (each in its own timezone).
  const outletsToday = ctx.outlets.length > 1
    ? await Promise.all(ctx.outlets.map(async (o) => {
        const d = iso(businessDate(new Date(), o.timezone));
        const s = await salesSummary(ctx, { from: d, to: d, outletIds: [o.id] });
        return { id: o.id, name: o.name, netSales: s.netSales, transactions: s.transactions };
      }))
    : [];

  return {
    outletsToday,
    outletName: outlet.name,
    timezone: outlet.timezone,
    // Same definitions as the Laporan page, compared with yesterday.
    kpi: {
      revenue: todayS.revenue,
      transactions: todayS.transactions,
      grossProfit: todayS.grossProfit,
      averageBasket: todayS.averageTicket,
    },
    vsYesterday: {
      revenue: change(todayS.revenue, yesterdayS.revenue),
      transactions: change(todayS.transactions, yesterdayS.transactions),
      grossProfit: change(todayS.grossProfit, yesterdayS.grossProfit),
      averageBasket: change(todayS.averageTicket, yesterdayS.averageTicket),
    },
    week: { netSales: weekS.netSales, previous: prevWeekS.netSales, change: change(weekS.netSales, prevWeekS.netSales) },
    trend,
    trendTotal: sum(trend.map((t) => t.total)).toFixed(2),
    topProducts,
    lowStock: lowStockItems,
    recent: recent.map((r) => ({
      id: r.id,
      number: r.number,
      total: r.total.toFixed(2),
      status: r.status,
      paymentStatus: r.paymentStatus,
      createdAt: r.createdAt,
      cashier: r.cashier.user.name,
    })),
  };
}
