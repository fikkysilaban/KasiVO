import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, PencilIcon } from "lucide-react";
import { requireContext, can } from "@/lib/session";
import { getPurchaseOrder } from "@/modules/purchasing/queries";
import { formatRupiah } from "@/lib/money";
import { formatDateTime } from "@/lib/time";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PoStatusBadge } from "../po-status-badge";
import { formatDate } from "../format";
import { PrintButton } from "./print-button";
import { PoStatusButton, ReceiveForm } from "./po-actions";

export const metadata: Metadata = { title: "Detail PO" };

const qty = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 3 });

export default async function PurchaseOrderPage({ params }: PageProps<"/purchase-orders/[id]">) {
  const ctx = await requireContext();
  if (!can(ctx, "purchase.manage")) return <Forbidden />;
  const { id } = await params;
  const data = await getPurchaseOrder(ctx, id);
  if (!data) notFound();
  const { po, items, receipts, receivedValue, createdByName } = data;
  const tz = po.outlet.timezone;
  const anyReceived = items.some((i) => i.quantityReceived.greaterThan(0));
  const receivable = po.status === "DRAFT" || po.status === "ORDERED" || po.status === "PARTIALLY_RECEIVED";

  return (
    <div className="grid gap-6">
      <Button variant="ghost" size="sm" asChild className="w-fit print:hidden"><Link href="/purchase-orders"><ArrowLeftIcon /> Semua PO</Link></Button>
      <PageHeader
        title={po.number}
        description={`${po.supplier.name} · ${po.outlet.name} · dibuat ${formatDate(po.orderDate)}${createdByName ? ` oleh ${createdByName}` : ""}`}
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <PoStatusBadge status={po.status} />
            {po.status === "DRAFT" && <Button size="sm" variant="outline" asChild><Link href={`/purchase-orders/${po.id}/edit`}><PencilIcon /> Ubah</Link></Button>}
            {po.status === "DRAFT" && <PoStatusButton id={po.id} action="order" label="Tandai dipesan" variant="default" />}
            {(po.status === "DRAFT" || po.status === "ORDERED") && !anyReceived && (
              <PoStatusButton id={po.id} action="cancel" label="Batalkan PO" confirm={`Batalkan ${po.number}?`} />
            )}
            {po.status === "PARTIALLY_RECEIVED" && (
              <PoStatusButton id={po.id} action="close" label="Selesaikan PO" confirm="Sisa barang yang belum datang tidak akan ditunggu lagi. Lanjutkan?" />
            )}
            <PrintButton />
          </div>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <Card className="py-0">
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Barang</TableHead>
                  <TableHead className="text-right">Dipesan</TableHead>
                  <TableHead className="text-right">Diterima</TableHead>
                  <TableHead className="text-right">Harga beli</TableHead>
                  <TableHead className="pr-5 text-right">Subtotal</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((i) => (
                  <TableRow key={i.id}>
                    <TableCell className="pl-5"><div className="font-medium">{i.label}</div><div className="text-xs text-muted-foreground">{i.variant.sku}</div></TableCell>
                    <TableCell className="text-right tabular-nums">{qty.format(Number(i.quantityOrdered))} {i.variant.product.unit}</TableCell>
                    <TableCell className={`text-right tabular-nums ${i.left.greaterThan(0) && anyReceived ? "text-warning" : ""}`}>{qty.format(Number(i.quantityReceived))}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatRupiah(i.unitCost)}</TableCell>
                    <TableCell className="pr-5 text-right font-medium tabular-nums">{formatRupiah(i.lineTotal)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="grid gap-1 text-sm">
            <div className="flex justify-between text-base font-semibold"><span>Total PO</span><span className="tabular-nums">{formatRupiah(po.total)}</span></div>
            {anyReceived && <div className="flex justify-between text-muted-foreground"><span>Nilai diterima</span><span className="tabular-nums text-foreground">{formatRupiah(receivedValue)}</span></div>}
            <div className="flex justify-between text-muted-foreground"><span>Perkiraan tiba</span><span className="text-foreground">{formatDate(po.expectedAt)}</span></div>
            {po.supplier.phone && <div className="flex justify-between text-muted-foreground"><span>Kontak</span><span className="text-foreground">{[po.supplier.contactName, po.supplier.phone].filter(Boolean).join(" · ")}</span></div>}
            {po.note && <p className="mt-2 text-muted-foreground">Catatan: {po.note}</p>}
          </CardContent>
        </Card>
      </div>
      {receivable && (
        <div className="print:hidden">
          <ReceiveForm key={receipts.length} poId={po.id}
            items={items.filter((i) => i.left.greaterThan(0)).map((i) => ({ id: i.id, label: i.label, unit: i.variant.product.unit, left: i.left.toString(), unitCost: i.unitCost.toFixed(2).replace(/\.00$/, "") }))} />
        </div>
      )}
      {receipts.length > 0 && (
        <Card className="print:hidden">
          <CardHeader><CardTitle>Riwayat penerimaan</CardTitle></CardHeader>
          <CardContent className="grid gap-2 text-sm">
            {receipts.map((r) => (
              <div key={r.id} className="flex flex-wrap justify-between gap-2 border-b pb-2 last:border-0">
                <div>
                  <div className="font-medium">{r.label} · {qty.format(Number(r.quantityDelta))}</div>
                  <div className="text-muted-foreground">{formatDateTime(r.createdAt, tz)}{r.createdBy ? ` · ${r.createdBy.user.name}` : ""}{r.note && r.note !== po.number ? ` · ${r.note.replace(`${po.number} · `, "")}` : ""}</div>
                </div>
                <div className="tabular-nums">{r.unitCost ? `${formatRupiah(r.unitCost)} / unit` : ""}</div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
