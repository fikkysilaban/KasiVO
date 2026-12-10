import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangleIcon, BoxesIcon, PackageXIcon, SearchIcon, WalletIcon } from "lucide-react";
import { requireContext, can } from "@/lib/session";
import { getStockSummary, listStock } from "@/modules/inventory/queries";
import { listCategories } from "@/modules/catalog/queries";
import { formatRupiah } from "@/lib/money";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { EmptyState } from "@/components/shared/empty-state";
import { StatCard } from "@/components/shared/stat-card";
import { selectClass } from "@/components/shared/form-classes";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { InventoryTabs } from "./_components/inventory-tabs";
import { Pager } from "./_components/pager";
import { qty } from "./_components/format";

export const metadata: Metadata = { title: "Inventori" };

export default async function InventoryPage({ searchParams }: PageProps<"/inventory">) {
  const ctx = await requireContext();
  if (!can(ctx, "inventory.view")) return <Forbidden />;
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" && sp[k] ? (sp[k] as string) : undefined);
  const filter = (["low", "out"] as const).find((f) => f === str("filter"));
  const f = { q: str("q"), categoryId: str("category"), filter, page: Number.parseInt(str("page") ?? "1", 10) || 1 };
  const [summary, stock, categories] = await Promise.all([
    getStockSummary(ctx.tenantId, ctx.activeOutletId),
    listStock(ctx.tenantId, ctx.activeOutletId, f),
    listCategories(ctx.tenantId),
  ]);
  const canCost = can(ctx, "product.cost.view");
  const canManage = can(ctx, "inventory.manage");
  const outlet = ctx.outlets.find((o) => o.id === ctx.activeOutletId)?.name;

  return (
    <div className="grid gap-6">
      <PageHeader title="Inventori" description={`Stok outlet ${outlet}. Stok hanya berubah lewat transaksi, stok masuk/keluar, atau stok opname.`} />
      <InventoryTabs canManage={canManage} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Produk dilacak" value={String(summary.variants)} hint="Termasuk tiap varian" icon={BoxesIcon} />
        <StatCard label="Stok menipis" value={String(summary.low)} hint="Di bawah batas minimum" icon={AlertTriangleIcon} />
        <StatCard label="Stok habis" value={String(summary.out)} icon={PackageXIcon} />
        {canCost && <StatCard label="Nilai persediaan" value={formatRupiah(summary.value)} hint="Stok × harga modal rata-rata" icon={WalletIcon} />}
      </div>

      <form className="flex flex-col gap-2 sm:flex-row" role="search">
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input name="q" defaultValue={f.q} placeholder="Cari nama, SKU, atau barcode" className="pl-9" aria-label="Cari stok" />
        </div>
        <select name="category" defaultValue={f.categoryId ?? ""} className={`${selectClass} sm:w-48`} aria-label="Kategori">
          <option value="">Semua kategori</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select name="filter" defaultValue={filter ?? ""} className={`${selectClass} sm:w-40`} aria-label="Kondisi stok">
          <option value="">Semua stok</option>
          <option value="low">Stok menipis</option>
          <option value="out">Stok habis</option>
        </select>
        <Button type="submit" variant="secondary">Terapkan</Button>
      </form>

      <Card className="py-0">
        <CardContent className="px-0">
          {stock.items.length === 0 ? (
            <EmptyState icon={BoxesIcon} className="m-5" title={f.q || f.categoryId || filter ? "Tidak ada stok yang cocok" : "Belum ada produk yang dilacak stoknya"}
              description={f.q || f.categoryId || filter ? undefined : "Tambahkan produk dengan opsi Lacak stok aktif."} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Produk</TableHead>
                  <TableHead>Kategori</TableHead>
                  <TableHead className="text-right">Stok</TableHead>
                  <TableHead className="text-right">Batas minimum</TableHead>
                  {canCost && <TableHead className="text-right">Modal / unit</TableHead>}
                  <TableHead className="pr-5">Kondisi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {stock.items.map((s) => (
                  <TableRow key={s.variantId}>
                    <TableCell className="pl-5">
                      <Link href={`/inventory/movements?variant=${s.variantId}`} className="font-medium hover:underline">{s.label}</Link>
                      <div className="text-xs text-muted-foreground">{s.sku}</div>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{s.categoryName ?? "-"}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{qty(s.quantity)} {s.unit}</TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">{Number(s.reorderPoint) > 0 ? qty(s.reorderPoint) : "-"}</TableCell>
                    {canCost && <TableCell className="text-right tabular-nums text-muted-foreground">{formatRupiah(s.costPrice)}</TableCell>}
                    <TableCell className="pr-5">
                      {s.status === "out" ? <Badge variant="destructive">Habis</Badge> : s.status === "low" ? <Badge variant="warning">Menipis</Badge> : <Badge variant="success">Aman</Badge>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      <Pager page={stock.page} pages={stock.pages} params={{ q: f.q, category: f.categoryId, filter }} />
    </div>
  );
}
