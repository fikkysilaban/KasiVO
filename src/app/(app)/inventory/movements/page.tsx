import type { Metadata } from "next";
import Link from "next/link";
import { HistoryIcon } from "lucide-react";
import { requireContext, can } from "@/lib/session";
import { listMovements, MOVEMENT_LABELS } from "@/modules/inventory/queries";
import { STOCK_OUT_REASONS } from "@/modules/inventory/schemas";
import type { MovementType } from "@/generated/prisma/client";
import { formatRupiah } from "@/lib/money";
import { formatDateTime } from "@/lib/time";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { EmptyState } from "@/components/shared/empty-state";
import { selectClass } from "@/components/shared/form-classes";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { InventoryTabs } from "../_components/inventory-tabs";
import { Pager } from "../_components/pager";
import { qty, signedQty } from "../_components/format";

export const metadata: Metadata = { title: "Riwayat Stok" };

export default async function MovementsPage({ searchParams }: PageProps<"/inventory/movements">) {
  const ctx = await requireContext();
  if (!can(ctx, "inventory.view")) return <Forbidden />;
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" && sp[k] ? (sp[k] as string) : undefined);
  const type = (Object.keys(MOVEMENT_LABELS) as MovementType[]).find((t) => t === str("type"));
  const variantId = str("variant");
  const page = Number.parseInt(str("page") ?? "1", 10) || 1;
  const { items, total, pages } = await listMovements(ctx.tenantId, ctx.activeOutletId, { variantId, type, page });
  const tz = ctx.outlets.find((o) => o.id === ctx.activeOutletId)?.timezone;
  const canCost = can(ctx, "product.cost.view");

  return (
    <div className="grid gap-6">
      <PageHeader title="Inventori" description={`Riwayat pergerakan stok: ${total} catatan. Catatan tidak dapat diubah atau dihapus.`} />
      <InventoryTabs canManage={can(ctx, "inventory.manage")} />
      <form className="flex flex-col gap-2 sm:flex-row sm:items-center">
        {variantId && <input type="hidden" name="variant" value={variantId} />}
        <select name="type" defaultValue={type ?? ""} className={`${selectClass} sm:w-56`} aria-label="Jenis pergerakan">
          <option value="">Semua jenis</option>
          {Object.entries(MOVEMENT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <Button type="submit" variant="secondary">Terapkan</Button>
        {variantId && (
          <Button variant="ghost" asChild><Link href="/inventory/movements">Tampilkan semua produk</Link></Button>
        )}
      </form>
      <Card className="py-0">
        <CardContent className="px-0">
          {items.length === 0 ? (
            <EmptyState icon={HistoryIcon} className="m-5" title="Belum ada pergerakan stok" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Waktu</TableHead>
                  <TableHead>Produk</TableHead>
                  <TableHead>Jenis</TableHead>
                  <TableHead className="text-right">Perubahan</TableHead>
                  <TableHead className="text-right">Stok akhir</TableHead>
                  <TableHead className="pr-5">Oleh / keterangan</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="pl-5 whitespace-nowrap text-muted-foreground">{formatDateTime(m.createdAt, tz)}</TableCell>
                    <TableCell>
                      <Link href={`/inventory/movements?variant=${m.variantId}`} className="font-medium hover:underline">{m.label}</Link>
                      <div className="text-xs text-muted-foreground">{m.sku}</div>
                    </TableCell>
                    <TableCell>
                      {MOVEMENT_LABELS[m.type]}
                      {m.reason && <div className="text-xs text-muted-foreground">{STOCK_OUT_REASONS[m.reason]}</div>}
                      {canCost && m.unitCost && <div className="text-xs text-muted-foreground">@ {formatRupiah(m.unitCost)}</div>}
                    </TableCell>
                    <TableCell className={`text-right font-medium tabular-nums ${Number(m.delta) < 0 ? "text-destructive" : "text-success"}`}>{signedQty(m.delta)}</TableCell>
                    <TableCell className="text-right tabular-nums">{qty(m.after)} {m.unit}</TableCell>
                    <TableCell className="pr-5">
                      {m.by}
                      {m.note && <div className="max-w-56 truncate text-xs text-muted-foreground" title={m.note}>{m.note}</div>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      <Pager page={page} pages={pages} params={{ type, variant: variantId }} />
    </div>
  );
}
