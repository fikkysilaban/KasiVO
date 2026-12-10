import type { Metadata } from "next";
import Link from "next/link";
import { HandCoinsIcon, SearchIcon } from "lucide-react";
import { requireContext, can } from "@/lib/session";
import { listReceivables } from "@/modules/receivables/queries";
import { formatRupiah } from "@/lib/money";
import { formatDateTime } from "@/lib/time";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { EmptyState } from "@/components/shared/empty-state";
import { SettlePayment } from "@/components/receivables/settle-payment";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { selectClass } from "@/components/shared/form-classes";

export const metadata: Metadata = { title: "Piutang" };

export default async function ReceivablesPage({ searchParams }: PageProps<"/receivables">) {
  const ctx = await requireContext();
  if (!can(ctx, "receivable.manage")) return <Forbidden />;
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : undefined;
  const customerId = typeof sp.customer === "string" ? sp.customer : undefined;
  const overdueDays = Number.parseInt(String(sp.age ?? ""), 10) || undefined;
  const { rows, total, customers } = await listReceivables(ctx, { q, customerId, overdueDays });
  const canSeeSale = can(ctx, "sale.view.all");

  return (
    <div className="grid gap-6">
      <PageHeader title="Piutang" description="Transaksi bayar nanti (kasbon) yang belum lunas." />
      <div className="grid gap-4 sm:grid-cols-3">
        <Card><CardHeader><CardTitle className="text-sm font-medium text-muted-foreground">Total piutang</CardTitle></CardHeader><CardContent className="text-2xl font-semibold tabular-nums">{formatRupiah(total)}</CardContent></Card>
        <Card><CardHeader><CardTitle className="text-sm font-medium text-muted-foreground">Transaksi belum lunas</CardTitle></CardHeader><CardContent className="text-2xl font-semibold tabular-nums">{rows.length}</CardContent></Card>
        <Card><CardHeader><CardTitle className="text-sm font-medium text-muted-foreground">Pelanggan berutang</CardTitle></CardHeader><CardContent className="text-2xl font-semibold tabular-nums">{customers.length}</CardContent></Card>
      </div>
      <form className="flex flex-wrap gap-2" role="search">
        <div className="relative min-w-60 flex-1">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input name="q" defaultValue={q} placeholder="Cari pelanggan, nomor HP, atau nomor transaksi" className="pl-9" aria-label="Cari piutang" />
        </div>
        <select name="age" defaultValue={overdueDays ? String(overdueDays) : ""} className={`${selectClass} sm:w-48`} aria-label="Umur piutang">
          <option value="">Semua umur</option>
          <option value="7">Lebih dari 7 hari</option>
          <option value="30">Lebih dari 30 hari</option>
          <option value="60">Lebih dari 60 hari</option>
        </select>
        {customerId && <input type="hidden" name="customer" value={customerId} />}
        <Button type="submit" variant="secondary">Terapkan</Button>
        {(q || customerId || overdueDays) && <Button variant="ghost" asChild><Link href="/receivables">Reset</Link></Button>}
      </form>
      <Card className="py-0">
        <CardContent className="px-0">
          {rows.length === 0 ? (
            <EmptyState icon={HandCoinsIcon} className="m-5" title="Tidak ada piutang" description="Transaksi bayar nanti dari layar Kasir akan muncul di sini sampai lunas." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Pelanggan</TableHead>
                  <TableHead>Transaksi</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Sudah dibayar</TableHead>
                  <TableHead className="text-right">Sisa</TableHead>
                  <TableHead>Umur</TableHead>
                  <TableHead className="pr-5 text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="pl-5">
                      {r.customer ? <Link href={`/receivables?customer=${r.customer.id}`} className="font-medium hover:underline">{r.customer.name}</Link> : "-"}
                      {r.customer?.phone && <div className="text-xs text-muted-foreground">{r.customer.phone}</div>}
                    </TableCell>
                    <TableCell>
                      {canSeeSale ? <Link href={`/transactions/${r.id}`} className="hover:underline">{r.number}</Link> : r.number}
                      <div className="text-xs text-muted-foreground">{formatDateTime(r.completedAt ?? r.createdAt, r.outlet.timezone)} · {r.outlet.name}</div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatRupiah(r.total)}</TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">{formatRupiah(r.paid)}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">{formatRupiah(r.due)}</TableCell>
                    <TableCell><Badge variant={r.ageDays >= 30 ? "destructive" : r.ageDays >= 7 ? "warning" : "secondary"}>{r.ageDays} hari</Badge></TableCell>
                    <TableCell className="pr-5 text-right"><SettlePayment saleId={r.id} number={r.number} due={r.due} customerName={r.customer?.name} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
