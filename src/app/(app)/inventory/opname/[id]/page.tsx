import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireContext, can } from "@/lib/session";
import { getAdjustment } from "@/modules/inventory/queries";
import { formatRupiah, money, sum } from "@/lib/money";
import { formatDateTime } from "@/lib/time";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { InventoryTabs } from "../../_components/inventory-tabs";
import { qty, signedQty } from "../../_components/format";

export const metadata: Metadata = { title: "Detail Stok Opname" };

export default async function OpnameDetailPage({ params }: PageProps<"/inventory/opname/[id]">) {
  const ctx = await requireContext();
  if (!can(ctx, "inventory.manage")) return <Forbidden />;
  const { id } = await params;
  const adj = await getAdjustment(ctx.tenantId, id);
  if (!adj || !ctx.outlets.some((o) => o.id === adj.outletId)) notFound();
  const tz = ctx.outlets.find((o) => o.id === adj.outletId)?.timezone;
  const canCost = can(ctx, "product.cost.view");
  const value = sum(adj.items.map((i) => money(i.difference).times(i.variant.costPrice)));

  return (
    <div className="grid gap-6">
      <PageHeader title={`Stok Opname ${adj.number}`}
        description={`Diposting ${adj.postedAt ? formatDateTime(adj.postedAt, tz) : "-"} oleh ${adj.createdBy.user.name}.${adj.note ? ` Catatan: ${adj.note}` : ""}`} />
      <InventoryTabs canManage />
      {canCost && (
        <p className="text-sm">Nilai selisih (dengan modal saat ini): <span className={`font-semibold ${value.isNegative() ? "text-destructive" : ""}`}>{formatRupiah(value)}</span></p>
      )}
      <Card className="py-0">
        <CardContent className="px-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-5">Produk</TableHead>
                <TableHead className="text-right">Stok sistem</TableHead>
                <TableHead className="text-right">Hasil hitung</TableHead>
                <TableHead className="pr-5 text-right">Selisih</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {adj.items.map((i) => {
                const d = i.difference.toString();
                return (
                  <TableRow key={i.id}>
                    <TableCell className="pl-5">
                      <div className="font-medium">{i.variant.name ? `${i.variant.product.name} (${i.variant.name})` : i.variant.product.name}</div>
                      <div className="text-xs text-muted-foreground">{i.variant.sku}</div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{qty(i.systemQuantity.toString())} {i.variant.product.unit}</TableCell>
                    <TableCell className="text-right tabular-nums">{qty(i.countedQuantity.toString())}</TableCell>
                    <TableCell className={`pr-5 text-right font-medium tabular-nums ${Number(d) < 0 ? "text-destructive" : Number(d) > 0 ? "text-success" : "text-muted-foreground"}`}>
                      {Number(d) === 0 ? "Sesuai" : signedQty(d)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
