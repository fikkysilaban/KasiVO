import "server-only";
import { tenantDb } from "@/lib/tenant-db";
import { money, sum } from "@/lib/money";
import { businessDate } from "@/lib/time";
import type { AppContext } from "@/lib/session";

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

  const [todayAgg, refundsToday, trendRows, topRows, lowStock, recent] = await Promise.all([
    db.sale.aggregate({
      where: { outletId: outlet.id, businessDate: today, status: { in: [...SOLD] } },
      _sum: { total: true, taxAmount: true, serviceCharge: true, totalCost: true },
      _count: { _all: true },
    }),
    db.refund.aggregate({ where: { outletId: outlet.id, businessDate: today }, _sum: { amount: true } }),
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

  const grossSales = money(todayAgg._sum.total ?? 0);
  const tax = money(todayAgg._sum.taxAmount ?? 0).plus(money(todayAgg._sum.serviceCharge ?? 0));
  const refunds = money(refundsToday._sum.amount ?? 0);
  const netSales = grossSales.minus(tax).minus(refunds);
  const grossProfit = netSales.minus(money(todayAgg._sum.totalCost ?? 0));
  const transactions = todayAgg._count._all;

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

  return {
    outletName: outlet.name,
    timezone: outlet.timezone,
    kpi: {
      netSales: netSales.toFixed(2),
      transactions,
      grossProfit: grossProfit.toFixed(2),
      averageBasket: transactions ? netSales.dividedBy(transactions).toFixed(2) : "0.00",
    },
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
