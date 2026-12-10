import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, PrinterIcon } from "lucide-react";
import { requireContext, can } from "@/lib/session";
import { getSaleDetail } from "@/modules/sales/list-queries";
import { PAYMENT_METHODS } from "@/modules/sales/schemas";
import { formatRupiah, money, sum } from "@/lib/money";
import { SettlePayment } from "@/components/receivables/settle-payment";
import { businessDate, formatDateTime } from "@/lib/time";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SaleStatusBadge } from "../status-badge";
import { SaleActions } from "./sale-actions";

export const metadata: Metadata = { title: "Detail Transaksi" };

const qty = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 3 });

export default async function SaleDetailPage({ params }: PageProps<"/transactions/[id]">) {
  const ctx = await requireContext();
  if (!can(ctx, "sale.view.all") && !can(ctx, "sale.view.own")) return <Forbidden />;
  const { id } = await params;
  const sale = await getSaleDetail(ctx, id);
  if (!sale) notFound();
  const tz = sale.outlet.timezone;
  const refunded = sum(sale.refunds.map((r) => r.amount));
  const sameDay = businessDate(new Date(), tz).getTime() === sale.businessDate.getTime();
  const canVoidBase = (status: string, today: boolean) => can(ctx, "sale.void") && status === "COMPLETED" && today;
  const due = money(sale.total).minus(sale.amountPaid).plus(sale.changeAmount);
  const unpaid = sale.paymentStatus !== "PAID" && (sale.status === "COMPLETED" || sale.status === "PARTIALLY_REFUNDED");
  const hasSettlements = sale.payments.some((p) => p.idempotencyKey);
  const canVoidPaid = canVoidBase(sale.status, sameDay) && !hasSettlements;
  const canRefund = can(ctx, "sale.refund") && sale.paymentStatus === "PAID" && (sale.status === "COMPLETED" || sale.status === "PARTIALLY_REFUNDED");
  const row = (label: string, value: string, strong = false) => (
    <div className={`flex justify-between ${strong ? "text-base font-semibold" : "text-muted-foreground"}`}><dt>{label}</dt><dd className="tabular-nums text-foreground">{value}</dd></div>
  );

  return (
    <div className="grid gap-6">
      <Button variant="ghost" size="sm" asChild className="w-fit"><Link href="/transactions"><ArrowLeftIcon /> Semua transaksi</Link></Button>
      <PageHeader
        title={sale.number}
        description={`${formatDateTime(sale.completedAt ?? sale.createdAt, tz)} · Kasir ${sale.cashier.user.name}${sale.customer ? ` · Pelanggan ${sale.customer.name}` : ""}`}
        actions={
          <>
            <SaleStatusBadge status={sale.status} paymentStatus={sale.paymentStatus} />
            {sale.receiptToken && (
              <Button variant="outline" size="sm" asChild><a href={`/r/${sale.receiptToken}`} target="_blank" rel="noopener"><PrinterIcon /> Struk</a></Button>
            )}
          </>
        }
      />
      {sale.status === "VOIDED" && (
        <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
          Dibatalkan {sale.voidedAt ? formatDateTime(sale.voidedAt, tz) : ""}. Alasan: {sale.voidReason}
        </p>
      )}
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <Card className="py-0">
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Barang</TableHead>
                  <TableHead className="text-right">Jumlah</TableHead>
                  <TableHead className="text-right">Harga</TableHead>
                  <TableHead className="text-right">Diskon</TableHead>
                  <TableHead className="pr-5 text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sale.items.map((i) => (
                  <TableRow key={i.id}>
                    <TableCell className="pl-5">
                      <div className="font-medium">{i.variantName ? `${i.productName} (${i.variantName})` : i.productName}</div>
                      <div className="text-xs text-muted-foreground">{i.sku}{i.note ? ` · ${i.note}` : ""}</div>
                      {i.quantityRefunded.greaterThan(0) && <div className="text-xs text-warning">Direfund {qty.format(Number(i.quantityRefunded))}</div>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{qty.format(Number(i.quantity))}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatRupiah(i.unitPrice)}</TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">{i.discountAmount.greaterThan(0) ? formatRupiah(i.discountAmount) : "-"}</TableCell>
                    <TableCell className="pr-5 text-right font-medium tabular-nums">{formatRupiah(i.lineTotal)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
        <div className="grid content-start gap-4">
          <Card>
            <CardContent>
              <dl className="grid gap-1 text-sm">
                {row("Subtotal", formatRupiah(sale.subtotal))}
                {sale.discountAmount.greaterThan(0) && row("Diskon transaksi", `- ${formatRupiah(sale.discountAmount)}`)}
                {sale.serviceCharge.greaterThan(0) && row("Biaya layanan", formatRupiah(sale.serviceCharge))}
                {sale.taxMode !== "NONE" && sale.taxAmount.greaterThan(0) && row(`${sale.taxName ?? "Pajak"} ${Number(sale.taxRate)}%${sale.taxMode === "INCLUSIVE" ? " (termasuk)" : ""}`, formatRupiah(sale.taxAmount))}
                {!sale.roundingAmount.isZero() && row("Pembulatan", formatRupiah(sale.roundingAmount))}
                {row("Total", formatRupiah(sale.total), true)}
                <div className="my-2 border-t" />
                {sale.payments.filter((p) => !p.idempotencyKey).map((p) => row(`${PAYMENT_METHODS[p.method]}${p.reference ? ` (${p.reference})` : ""}`, formatRupiah(p.tendered ?? p.amount)))}
                {sale.changeAmount.greaterThan(0) && row("Kembalian", formatRupiah(sale.changeAmount))}
                {sale.payments.filter((p) => p.idempotencyKey).map((p) => row(`Pelunasan ${PAYMENT_METHODS[p.method]} ${formatDateTime(p.paidAt, tz)}`, formatRupiah(p.amount)))}
                {unpaid && row("Sisa tagihan", formatRupiah(due), true)}
                {refunded.greaterThan(0) && row("Sudah direfund", `- ${formatRupiah(refunded)}`)}
                {can(ctx, "product.cost.view") && row("HPP", formatRupiah(sale.totalCost))}
              </dl>
              {sale.note && <p className="mt-3 text-sm text-muted-foreground">Catatan: {sale.note}</p>}
            </CardContent>
          </Card>
          {unpaid && can(ctx, "receivable.manage") && (
            <Card>
              <CardContent className="grid gap-2 text-sm">
                <p>Transaksi bayar nanti. Sisa tagihan <span className="font-semibold">{formatRupiah(due)}</span>.</p>
                <SettlePayment saleId={sale.id} number={sale.number} due={due.toFixed(2)} customerName={sale.customer?.name} />
              </CardContent>
            </Card>
          )}
          {(canVoidPaid || canRefund) && (
            <SaleActions
              saleId={sale.id}
              canVoid={canVoidPaid}
              canRefund={canRefund}
              items={sale.items.map((i) => ({
                id: i.id, label: i.variantName ? `${i.productName} (${i.variantName})` : i.productName,
                left: i.quantity.minus(i.quantityRefunded).toString(),
              }))}
              defaultMethod={sale.payments[0]?.method ?? "CASH"}
            />
          )}
          {!canVoidPaid && !hasSettlements && can(ctx, "sale.void") && sale.status === "COMPLETED" && !sameDay && (
            <p className="text-xs text-muted-foreground">Transaksi hari sebelumnya tidak bisa dibatalkan; gunakan refund.</p>
          )}
        </div>
      </div>
      {sale.refunds.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Riwayat refund</CardTitle></CardHeader>
          <CardContent className="grid gap-3 text-sm">
            {sale.refunds.map((r) => (
              <div key={r.id} className="flex flex-wrap justify-between gap-2 border-b pb-2 last:border-0">
                <div>
                  <div className="font-medium">{r.number} · {PAYMENT_METHODS[r.method]}</div>
                  <div className="text-muted-foreground">{formatDateTime(r.createdAt, tz)} · {r.createdBy.user.name} · {r.reason}{r.restock ? " · stok dikembalikan" : ""}</div>
                </div>
                <div className="font-semibold tabular-nums">{formatRupiah(r.amount)}</div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
