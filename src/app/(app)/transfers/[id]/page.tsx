import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireContext, can } from "@/lib/session";
import { formatDateTime } from "@/lib/time";
import { getTransfer } from "@/modules/transfers/queries";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { qty } from "../../inventory/_components/format";
import { TransferStatusBadge } from "../status-badge";
import { CancelTransferButton, ReceiveTransferForm } from "./transfer-actions";

export const metadata: Metadata = { title: "Detail Transfer" };

export default async function TransferDetailPage({ params }: PageProps<"/transfers/[id]">) {
  const ctx = await requireContext();
  if (!can(ctx, "inventory.view")) return <Forbidden />;
  const { id } = await params;
  const t = await getTransfer(ctx, id);
  if (!t) notFound();
  const canManage = can(ctx, "inventory.manage");
  const canReceive = canManage && t.status === "SENT" && t.toOutletId === ctx.activeOutletId;
  const canCancel = canManage && t.status === "SENT" && t.fromOutletId === ctx.activeOutletId;
  const canSwitchToDest = ctx.outlets.some((o) => o.id === t.toOutletId);
  const name = (i: (typeof t.items)[number]) => (i.variant.name ? `${i.variant.product.name} (${i.variant.name})` : i.variant.product.name);

  return (
    <div className="grid gap-6">
      <PageHeader
        title={`Transfer ${t.number}`}
        description={`${t.fromOutlet.name} → ${t.toOutlet.name}`}
        actions={<>
          {canCancel && <CancelTransferButton id={t.id} />}
          <Button variant="outline" asChild><Link href="/transfers">Kembali</Link></Button>
        </>}
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card className="py-0">
          <CardContent className="px-0">
            {canReceive ? (
              <ReceiveTransferForm
                transferId={t.id}
                items={t.items.map((i) => ({ id: i.id, name: name(i), sku: i.variant.sku, unit: i.variant.product.unit, sent: i.quantitySent.toString() }))}
              />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-5">Produk</TableHead>
                    <TableHead className="text-right">Dikirim</TableHead>
                    <TableHead className="pr-5 text-right">Diterima</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {t.items.map((i) => {
                    const short = i.quantityReceived !== null && i.quantityReceived.lessThan(i.quantitySent);
                    return (
                      <TableRow key={i.id}>
                        <TableCell className="pl-5"><div className="font-medium">{name(i)}</div><div className="text-xs text-muted-foreground">{i.variant.sku}</div></TableCell>
                        <TableCell className="text-right tabular-nums">{qty(i.quantitySent.toString())} {i.variant.product.unit}</TableCell>
                        <TableCell className="pr-5 text-right tabular-nums">
                          {i.quantityReceived === null ? "-" : `${qty(i.quantityReceived.toString())} ${i.variant.product.unit}`}
                          {short && <div className="text-xs text-destructive">Kurang {qty(i.quantitySent.minus(i.quantityReceived!).toString())}</div>}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Info transfer</CardTitle></CardHeader>
          <CardContent className="grid gap-3 text-sm">
            <div className="flex justify-between gap-2"><span className="text-muted-foreground">Status</span><TransferStatusBadge status={t.status} /></div>
            <div className="flex justify-between gap-2"><span className="text-muted-foreground">Dari</span><span>{t.fromOutlet.name}</span></div>
            <div className="flex justify-between gap-2"><span className="text-muted-foreground">Ke</span><span>{t.toOutlet.name}</span></div>
            <div className="flex justify-between gap-2"><span className="text-muted-foreground">Dikirim</span><span className="text-right">{formatDateTime(t.sentAt)}{t.sentBy && <><br />oleh {t.sentBy}</>}</span></div>
            {t.receivedAt && <div className="flex justify-between gap-2"><span className="text-muted-foreground">Diterima</span><span className="text-right">{formatDateTime(t.receivedAt)}{t.receivedBy && <><br />oleh {t.receivedBy}</>}</span></div>}
            {t.cancelledAt && <div className="flex justify-between gap-2"><span className="text-muted-foreground">Dibatalkan</span><span className="text-right">{formatDateTime(t.cancelledAt)}{t.cancelledBy && <><br />oleh {t.cancelledBy}</>}</span></div>}
            {t.note && <div><div className="text-muted-foreground">Catatan pengirim</div><p>{t.note}</p></div>}
            {t.receiveNote && <div><div className="text-muted-foreground">Catatan penerima</div><p>{t.receiveNote}</p></div>}
            {t.status === "SENT" && !canReceive && (
              <p className="text-muted-foreground">
                Menunggu diterima oleh {t.toOutlet.name}.{canManage && canSwitchToDest && " Pindah ke outlet itu lewat pilihan outlet di atas untuk menerimanya."}
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
