/** Turns report queries into one table-shaped document used by the page, Excel and PDF exports. */
import "server-only";
import type { AppContext } from "@/lib/session";
import { formatDateTime } from "@/lib/time";
import { formatRupiah, money } from "@/lib/money";
import { PAYMENT_METHODS } from "@/modules/sales/schemas";
import {
  expensesByCategory, paymentMethods, salesByCashier, salesByCategory, salesByProduct, salesSummary, salesTrend, shiftReport, stockReport,
  type Granularity, type ReportRange,
} from "./queries";

export const REPORT_TABS = {
  summary: "Ringkasan & laba rugi",
  outlets: "Per outlet",
  products: "Per produk",
  categories: "Per kategori",
  payments: "Metode pembayaran",
  cashiers: "Per kasir",
  shifts: "Shift kasir",
  stock: "Stok & nilai persediaan",
  expenses: "Biaya operasional",
} as const;
export type ReportTab = keyof typeof REPORT_TABS;

export type ColumnType = "text" | "money" | "number" | "percent";
export type Column = { key: string; label: string; type: ColumnType };
export type Row = Record<string, string | number | null>;
export type ReportTable = { title: string; columns: Column[]; rows: Row[]; total?: Row; note?: string };
export type ReportDoc = { title: string; period: string; outletLabel: string; kpis: { label: string; value: string; type: ColumnType; hint?: string }[]; tables: ReportTable[] };

const GRAN_LABEL: Record<Granularity, string> = { day: "Harian", week: "Mingguan (mulai Senin)", month: "Bulanan" };

export async function buildReport(ctx: AppContext, tab: ReportTab, range: ReportRange, g: Granularity, meta: { period: string; outletLabel: string }): Promise<ReportDoc> {
  const base = { title: REPORT_TABS[tab], ...meta };
  switch (tab) {
    case "summary": {
      const [s, trend] = await Promise.all([salesSummary(ctx, range), salesTrend(ctx, range, g)]);
      return {
        ...base,
        kpis: [
          { label: "Penjualan bersih", value: s.netSales, type: "money", hint: `${s.transactions} transaksi` },
          { label: "Laba kotor", value: s.grossProfit, type: "money", hint: `Margin ${s.grossMargin}%` },
          { label: "Laba bersih", value: s.netProfit, type: "money", hint: "Setelah biaya operasional" },
          { label: "Rata-rata per transaksi", value: s.averageTicket, type: "money" },
        ],
        tables: [
          {
            title: "Laba rugi",
            columns: [{ key: "label", label: "Pos", type: "text" }, { key: "value", label: "Nominal", type: "money" }],
            rows: [
              { label: "Total penjualan (termasuk pajak & layanan)", value: s.total },
              { label: `Refund (${s.refundCount})`, value: `-${s.refunds}` },
              { label: "Penjualan bersih", value: s.netSales },
              { label: "Pajak (PB1/PPN) yang ditagih", value: `-${s.tax}` },
              ...(Number(s.rounding) !== 0 ? [{ label: "Pembulatan tunai", value: money(s.rounding).negated().toFixed(2) }] : []),
              { label: "Pendapatan", value: s.revenue },
              { label: "HPP (harga pokok penjualan)", value: `-${s.cogs}` },
              { label: "Laba kotor", value: s.grossProfit },
              { label: "Biaya operasional", value: `-${s.expenses}` },
              { label: "Laba bersih", value: s.netProfit },
            ],
            note: `Diskon yang diberikan ${formatRupiah(s.discounts)}; biaya layanan ${formatRupiah(s.serviceCharge)}; transaksi dibatalkan ${s.voidCount} (${formatRupiah(s.voids)}); piutang yang belum lunas dari periode ini ${formatRupiah(s.receivables)}. HPP memakai harga modal saat barang terjual.`,
          },
          {
            title: `Tren ${GRAN_LABEL[g].toLowerCase()}`,
            columns: [
              { key: "period", label: "Periode", type: "text" }, { key: "transactions", label: "Transaksi", type: "number" },
              { key: "netSales", label: "Penjualan bersih", type: "money" }, { key: "grossProfit", label: "Laba kotor", type: "money" },
              { key: "expenses", label: "Biaya", type: "money" }, { key: "netProfit", label: "Laba bersih", type: "money" },
            ],
            rows: trend.map((t) => ({ ...t, period: periodLabel(t.period, g) })),
          },
        ],
      };
    }
    case "products": {
      const rows = await salesByProduct(ctx, range);
      return {
        ...base, kpis: [],
        tables: [{
          title: "Penjualan per produk",
          columns: [
            { key: "name", label: "Produk", type: "text" }, { key: "sku", label: "SKU", type: "text" }, { key: "category", label: "Kategori", type: "text" },
            { key: "quantity", label: "Terjual", type: "number" }, { key: "revenue", label: "Pendapatan", type: "money" }, { key: "cogs", label: "HPP", type: "money" },
            { key: "profit", label: "Laba kotor", type: "money" }, { key: "margin", label: "Margin", type: "percent" },
          ],
          rows,
          total: totalRow(rows, ["revenue", "cogs", "profit"], { name: "Total" }),
          note: "Jumlah setelah refund. Pendapatan sudah dikurangi diskon dan tanpa pajak, layanan, dan pembulatan.",
        }],
      };
    }
    case "categories": {
      const rows = await salesByCategory(ctx, range);
      return {
        ...base, kpis: [],
        tables: [{
          title: "Penjualan per kategori",
          columns: [
            { key: "category", label: "Kategori", type: "text" }, { key: "products", label: "Produk terjual", type: "number" }, { key: "quantity", label: "Jumlah", type: "number" },
            { key: "revenue", label: "Pendapatan", type: "money" }, { key: "cogs", label: "HPP", type: "money" }, { key: "profit", label: "Laba kotor", type: "money" }, { key: "margin", label: "Margin", type: "percent" },
          ],
          rows,
          total: totalRow(rows, ["revenue", "cogs", "profit"], { category: "Total" }),
        }],
      };
    }
    case "payments": {
      const rows = (await paymentMethods(ctx, range)).map((r) => ({ ...r, method: PAYMENT_METHODS[r.method as keyof typeof PAYMENT_METHODS] ?? r.method }));
      return {
        ...base, kpis: [],
        tables: [{
          title: "Uang masuk per metode",
          columns: [
            { key: "method", label: "Metode", type: "text" }, { key: "count", label: "Pembayaran", type: "number" }, { key: "received", label: "Diterima", type: "money" },
            { key: "refunded", label: "Refund", type: "money" }, { key: "net", label: "Bersih", type: "money" },
          ],
          rows,
          total: totalRow(rows, ["received", "refunded", "net"], { method: "Total" }),
          note: "Berdasarkan tanggal uang diterima, termasuk pelunasan piutang.",
        }],
      };
    }
    case "outlets": {
      // Always every outlet the member can see, whatever the outlet filter says.
      const outlets = ctx.outlets;
      const sums = await Promise.all(outlets.map((o) => salesSummary(ctx, { ...range, outletIds: [o.id] })));
      const rows = outlets.map((o, i) => ({
        outlet: o.name, transactions: sums[i].transactions, netSales: sums[i].netSales, grossProfit: sums[i].grossProfit,
        expenses: sums[i].expenses, netProfit: sums[i].netProfit,
        averageBasket: sums[i].transactions ? money(sums[i].netSales).dividedBy(sums[i].transactions).toFixed(0) : "0",
      }));
      const total = totalRow(rows, ["netSales", "grossProfit", "expenses", "netProfit"], { outlet: "Total" });
      total.transactions = rows.reduce((a, r) => a + r.transactions, 0);
      return {
        ...base, outletLabel: "Semua outlet",
        kpis: [
          { label: "Penjualan bersih semua outlet", value: String(total.netSales), type: "money", hint: `${outlets.length} outlet` },
          { label: "Laba bersih semua outlet", value: String(total.netProfit), type: "money" },
        ],
        tables: [{
          title: "Perbandingan outlet",
          columns: [
            { key: "outlet", label: "Outlet", type: "text" }, { key: "transactions", label: "Transaksi", type: "number" },
            { key: "netSales", label: "Penjualan bersih", type: "money" }, { key: "averageBasket", label: "Rata-rata/transaksi", type: "money" },
            { key: "grossProfit", label: "Laba kotor", type: "money" }, { key: "expenses", label: "Biaya", type: "money" }, { key: "netProfit", label: "Laba bersih", type: "money" },
          ],
          rows,
          total,
        }],
      };
    }
    case "cashiers": {
      const rows = await salesByCashier(ctx, range);
      return {
        ...base, kpis: [],
        tables: [{
          title: "Penjualan per kasir",
          columns: [
            { key: "name", label: "Kasir", type: "text" }, { key: "transactions", label: "Transaksi", type: "number" }, { key: "total", label: "Total penjualan", type: "money" },
            { key: "orderDiscounts", label: "Diskon transaksi", type: "money" }, { key: "voids", label: "Dibatalkan", type: "number" },
          ],
          rows,
          total: totalRow(rows, ["total", "orderDiscounts"], { name: "Total" }),
        }],
      };
    }
    case "shifts": {
      const rows = (await shiftReport(ctx, range)).map((x) => ({
        cashier: x.cashier, outlet: x.outlet, openedAt: formatDateTime(x.openedAt, x.timezone), closedAt: x.closedAt ? formatDateTime(x.closedAt, x.timezone) : "Masih dibuka",
        openingCash: x.openingCash, expectedCash: x.expectedCash, countedCash: x.countedCash, difference: x.difference,
      }));
      return {
        ...base, kpis: [],
        tables: [{
          title: "Shift kasir",
          columns: [
            { key: "cashier", label: "Kasir", type: "text" }, { key: "outlet", label: "Outlet", type: "text" }, { key: "openedAt", label: "Dibuka", type: "text" }, { key: "closedAt", label: "Ditutup", type: "text" },
            { key: "openingCash", label: "Modal awal", type: "money" }, { key: "expectedCash", label: "Seharusnya", type: "money" }, { key: "countedCash", label: "Dihitung", type: "money" }, { key: "difference", label: "Selisih", type: "money" },
          ],
          rows,
          total: totalRow(rows, ["difference"], { cashier: "Total selisih" }),
        }],
      };
    }
    case "stock": {
      const st = await stockReport(ctx, range.outletIds);
      return {
        ...base, period: `Posisi saat ini (${meta.period.split(" · ")[1] ?? "sekarang"})`,
        kpis: [
          { label: "Nilai persediaan (modal)", value: st.costValue, type: "money" },
          { label: "Nilai jual persediaan", value: st.retailValue, type: "money" },
          { label: "Stok menipis", value: String(st.lowCount), type: "number" },
          { label: "Stok habis", value: String(st.outCount), type: "number" },
        ],
        tables: [{
          title: "Persediaan",
          columns: [
            { key: "name", label: "Produk", type: "text" }, { key: "sku", label: "SKU", type: "text" }, { key: "category", label: "Kategori", type: "text" },
            { key: "quantity", label: "Stok", type: "number" }, { key: "unit", label: "Satuan", type: "text" }, { key: "reorderPoint", label: "Batas minimum", type: "number" },
            { key: "costPrice", label: "Harga modal", type: "money" }, { key: "costValue", label: "Nilai modal", type: "money" }, { key: "retailValue", label: "Nilai jual", type: "money" },
          ],
          rows: st.items.map(({ low, ...i }) => ({ ...i, status: low ? "Menipis" : "" })),
          total: { name: "Total", costValue: st.costValue, retailValue: st.retailValue },
          note: "Stok minus dihitung nol untuk nilai persediaan.",
        }],
      };
    }
    case "expenses": {
      const rows = await expensesByCategory(ctx, range);
      return {
        ...base, kpis: [],
        tables: [{
          title: "Biaya per kategori",
          columns: [{ key: "category", label: "Kategori", type: "text" }, { key: "count", label: "Catatan", type: "number" }, { key: "total", label: "Total", type: "money" }],
          rows,
          total: totalRow(rows, ["total"], { category: "Total" }),
        }],
      };
    }
  }
}

function totalRow(rows: Row[], keys: string[], label: Row): Row {
  const out: Row = { ...label };
  for (const k of keys) out[k] = rows.reduce((a, r) => a.plus(money(r[k] ?? 0)), money(0)).toFixed(2);
  return out;
}

const DAY = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const MONTH = new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric", timeZone: "UTC" });
function periodLabel(iso: string, g: Granularity) {
  const d = new Date(`${iso}T00:00:00Z`);
  if (g === "month") return MONTH.format(d);
  if (g === "week") return `Minggu ${DAY.format(d)}`;
  return DAY.format(d);
}
