import type { Metadata } from "next";
import Link from "next/link";
import { BanknoteIcon, PackageIcon, ReceiptIcon, ShoppingBasketIcon, TrendingUpIcon, TriangleAlertIcon } from "lucide-react";
import { redirect } from "next/navigation";
import { requireContext, can } from "@/lib/session";
import { getDashboard } from "@/modules/dashboard/queries";
import { formatRupiah } from "@/lib/money";
import { formatDateTime } from "@/lib/time";
import { PageHeader } from "@/components/shared/page-header";
import { Delta, StatCard } from "@/components/shared/stat-card";
import { EmptyState } from "@/components/shared/empty-state";
import { Forbidden } from "@/components/shared/forbidden";
import { SalesTrendChart } from "@/components/shared/sales-trend-chart";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata: Metadata = { title: "Dasbor" };

const STATUS: Record<string, { label: string; variant: "success" | "warning" | "destructive" | "secondary" }> = {
  COMPLETED: { label: "Lunas", variant: "success" },
  PARTIALLY_REFUNDED: { label: "Refund sebagian", variant: "warning" },
  REFUNDED: { label: "Dikembalikan", variant: "secondary" },
  VOIDED: { label: "Dibatalkan", variant: "destructive" },
};

export default async function DashboardPage() {
  const ctx = await requireContext();
  if (!can(ctx, "dashboard.view")) {
    // Cashiers have no dashboard; send them straight to the POS.
    if (can(ctx, "pos.sale.create")) redirect("/pos");
    return <Forbidden />;
  }
  const d = await getDashboard(ctx);
  const noSales = d.trend.every((t) => t.transactions === 0);

  return (
    <div className="grid gap-6">
      <PageHeader title="Dasbor" description={`Ringkasan hari ini di ${d.outletName}, ${formatDateTime(new Date(), d.timezone)}`} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Pendapatan hari ini" value={formatRupiah(d.kpi.revenue)} hint="Setelah diskon dan refund, tanpa pajak" icon={BanknoteIcon} delta={{ pct: d.vsYesterday.revenue, label: "vs kemarin" }} />
        <StatCard label="Transaksi" value={String(d.kpi.transactions)} icon={ReceiptIcon} delta={{ pct: d.vsYesterday.transactions, label: "vs kemarin" }} />
        <StatCard label="Laba kotor" value={formatRupiah(d.kpi.grossProfit)} hint="Pendapatan dikurangi HPP" icon={TrendingUpIcon} delta={{ pct: d.vsYesterday.grossProfit, label: "vs kemarin" }} />
        <StatCard label="Rata-rata per transaksi" value={formatRupiah(d.kpi.averageBasket)} icon={ShoppingBasketIcon} delta={{ pct: d.vsYesterday.averageBasket, label: "vs kemarin" }} />
      </div>

      {d.outletsToday.length > 1 && (
        <Card>
          <CardHeader>
            <CardTitle>Semua outlet hari ini</CardTitle>
            <CardDescription>
              Total {formatRupiah(d.outletsToday.reduce((a, o) => a + Number(o.netSales), 0))} dari {d.outletsToday.reduce((a, o) => a + o.transactions, 0)} transaksi ·{" "}
              <Link href="/reports?tab=outlets" className="underline">Bandingkan di laporan</Link>
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {d.outletsToday.map((o) => (
              <div key={o.id} className="rounded-lg border p-3">
                <div className="truncate text-sm text-muted-foreground">{o.name}</div>
                <div className="text-lg font-semibold tabular-nums">{formatRupiah(o.netSales)}</div>
                <div className="text-xs text-muted-foreground">{o.transactions} transaksi</div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Tren penjualan 7 hari</CardTitle>
            <CardDescription className="flex flex-wrap items-center gap-x-2">
              <span>Penjualan bersih {formatRupiah(d.week.netSales)}</span>
              <Delta pct={d.week.change} label={`vs 7 hari sebelumnya (${formatRupiah(d.week.previous)})`} />
            </CardDescription>
          </CardHeader>
          <CardContent>
            {noSales ? (
              <EmptyState icon={TrendingUpIcon} title="Belum ada penjualan" description="Grafik akan terisi setelah transaksi pertama dibuat di halaman Kasir." />
            ) : (
              <SalesTrendChart data={d.trend} />
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Produk terlaris</CardTitle>
            <CardDescription>7 hari terakhir, berdasarkan jumlah</CardDescription>
          </CardHeader>
          <CardContent>
            {d.topProducts.length === 0 ? (
              <EmptyState icon={PackageIcon} title="Belum ada data" />
            ) : (
              <ol className="grid gap-3">
                {d.topProducts.map((p, i) => (
                  <li key={p.name} className="flex items-center gap-3 text-sm">
                    <span className="flex size-6 items-center justify-center rounded-full bg-accent text-xs font-semibold text-primary">{i + 1}</span>
                    <span className="flex-1 truncate">{p.name}</span>
                    <span className="text-muted-foreground tabular-nums">{p.qty}</span>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>

      {d.outletsToday.length > 1 && (
        <Card>
          <CardHeader>
            <CardTitle>Semua outlet hari ini</CardTitle>
            <CardDescription>
              Total {formatRupiah(d.outletsToday.reduce((a, o) => a + Number(o.netSales), 0))} dari {d.outletsToday.reduce((a, o) => a + o.transactions, 0)} transaksi ·{" "}
              <Link href="/reports?tab=outlets" className="underline">Bandingkan di laporan</Link>
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {d.outletsToday.map((o) => (
              <div key={o.id} className="rounded-lg border p-3">
                <div className="truncate text-sm text-muted-foreground">{o.name}</div>
                <div className="text-lg font-semibold tabular-nums">{formatRupiah(o.netSales)}</div>
                <div className="text-xs text-muted-foreground">{o.transactions} transaksi</div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Transaksi terbaru</CardTitle>
          </CardHeader>
          <CardContent>
            {d.recent.length === 0 ? (
              <EmptyState icon={ReceiptIcon} title="Belum ada transaksi" />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>No. Struk</TableHead>
                    <TableHead>Waktu</TableHead>
                    <TableHead>Kasir</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {d.recent.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="font-medium">{r.number}</TableCell>
                      <TableCell className="text-muted-foreground">{formatDateTime(r.createdAt, d.timezone)}</TableCell>
                      <TableCell>{r.cashier}</TableCell>
                      <TableCell>
                        <Badge variant={STATUS[r.status]?.variant ?? "secondary"}>{STATUS[r.status]?.label ?? r.status}</Badge>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{formatRupiah(r.total)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Stok menipis</CardTitle>
            <CardDescription>Di bawah atau sama dengan batas minimum</CardDescription>
          </CardHeader>
          <CardContent>
            {d.lowStock.length === 0 ? (
              <EmptyState icon={TriangleAlertIcon} title="Tidak ada stok menipis" />
            ) : (
              <ul className="grid gap-3">
                {d.lowStock.map((s) => (
                  <li key={s.sku} className="flex items-center justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <div className="truncate">{s.name}</div>
                      <div className="text-xs text-muted-foreground">{s.sku}</div>
                    </div>
                    <Badge variant="warning">
                      {s.quantity} / {s.reorderPoint}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
