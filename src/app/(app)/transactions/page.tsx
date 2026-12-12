import type { Metadata } from "next";
import Link from "next/link";
import { ReceiptIcon } from "lucide-react";
import { requireContext, can } from "@/lib/session";
import { listCashiers, listSales, SALE_STATUS_LABELS, type SaleFilter } from "@/modules/sales/list-queries";
import { PAYMENT_LABELS, PAYMENT_METHODS } from "@/modules/sales/schemas";
import { formatRupiah } from "@/lib/money";
import { formatDateTime } from "@/lib/time";
import type { PaymentMethodType, SaleStatus } from "@/generated/prisma/client";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { EmptyState } from "@/components/shared/empty-state";
import { selectClass } from "@/components/shared/form-classes";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Pager } from "../inventory/_components/pager";
import { SaleStatusBadge } from "./status-badge";

export const metadata: Metadata = { title: "Transaksi" };

export default async function TransactionsPage({ searchParams }: PageProps<"/transactions">) {
  const ctx = await requireContext();
  if (!can(ctx, "sale.view.all") && !can(ctx, "sale.view.own")) return <Forbidden />;
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" && sp[k] ? (sp[k] as string) : undefined);
  const f: SaleFilter = {
    from: str("from"), to: str("to"), q: str("q"), cashierId: str("cashier"),
    status: (Object.keys(SALE_STATUS_LABELS) as SaleStatus[]).find((s) => s === str("status")),
    method: (Object.keys(PAYMENT_METHODS) as PaymentMethodType[]).find((m) => m === str("method")),
    page: Number.parseInt(str("page") ?? "1", 10) || 1,
  };
  const [{ rows, total, sum, page, pages }, cashiers] = await Promise.all([listSales(ctx, f), listCashiers(ctx)]);
  const tz = ctx.outlets.find((o) => o.id === ctx.activeOutletId)?.timezone;
  const all = can(ctx, "sale.view.all");

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Transaksi"
        description={`${total} transaksi${all ? "" : " Anda"} · penjualan bersih ${formatRupiah(sum)} (tanpa transaksi batal, sebelum refund).`}
      />
      <form className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[1fr_auto_auto_auto_auto_auto_auto]">
        <Input name="q" defaultValue={f.q} placeholder="Nomor struk" aria-label="Nomor struk" />
        <Input type="date" name="from" defaultValue={f.from} aria-label="Dari tanggal" />
        <Input type="date" name="to" defaultValue={f.to} aria-label="Sampai tanggal" />
        <select name="status" defaultValue={f.status ?? ""} className={selectClass} aria-label="Status">
          <option value="">Semua status</option>
          {Object.entries(SALE_STATUS_LABELS).filter(([k]) => k !== "OPEN").map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select name="method" defaultValue={f.method ?? ""} className={selectClass} aria-label="Metode bayar">
          <option value="">Semua metode</option>
          {Object.entries(PAYMENT_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        {all ? (
          <select name="cashier" defaultValue={f.cashierId ?? ""} className={selectClass} aria-label="Kasir">
            <option value="">Semua kasir</option>
            {cashiers.map((c) => <option key={c.id} value={c.id}>{c.user.name}</option>)}
          </select>
        ) : <span />}
        <Button type="submit" variant="secondary">Terapkan</Button>
      </form>
      <Card className="py-0">
        <CardContent className="px-0">
          {rows.length === 0 ? (
            <EmptyState icon={ReceiptIcon} className="m-5" title="Belum ada transaksi" description="Transaksi dari layar Kasir akan muncul di sini." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Nomor</TableHead>
                  <TableHead>Waktu</TableHead>
                  <TableHead>Kasir</TableHead>
                  <TableHead>Pembayaran</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="pr-5">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="pl-5">
                      <Link href={`/transactions/${s.id}`} className="font-medium hover:underline">{s.number}</Link>
                      <div className="text-xs text-muted-foreground">{s._count.items} baris</div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{formatDateTime(s.createdAt, tz)}</TableCell>
                    <TableCell>{s.cashier.user.name}</TableCell>
                    <TableCell className="text-muted-foreground">{[...new Set(s.payments.map((p) => PAYMENT_LABELS[p.method]))].join(" + ")}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{formatRupiah(s.total)}</TableCell>
                    <TableCell className="pr-5"><SaleStatusBadge status={s.status} paymentStatus={s.paymentStatus} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      <Pager page={page} pages={pages} params={{ q: f.q, from: f.from, to: f.to, status: f.status, method: f.method, cashier: f.cashierId }} />
    </div>
  );
}

