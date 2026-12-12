import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, GiftIcon, ReceiptIcon, ShoppingBagIcon, WalletIcon } from "lucide-react";
import { getLoyaltyConfig } from "@/modules/loyalty/service";
import { LOYALTY_TYPE_LABELS } from "@/modules/loyalty/schemas";
import { requireContext, can } from "@/lib/session";
import { getCustomer } from "@/modules/customers/queries";
import { formatRupiah } from "@/lib/money";
import { formatDateTime } from "@/lib/time";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { StatCard } from "@/components/shared/stat-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SaleStatusBadge } from "../../transactions/status-badge";
import { CustomerForm } from "../customer-form";
import { DeleteCustomer } from "./delete-customer";
import { AdjustPoints } from "./adjust-points";

export const metadata: Metadata = { title: "Detail Pelanggan" };

export default async function CustomerPage({ params }: PageProps<"/customers/[id]">) {
  const ctx = await requireContext();
  if (!can(ctx, "customer.view")) return <Forbidden />;
  const { id } = await params;
  const data = await getCustomer(ctx.tenantId, id);
  if (!data) notFound();
  const { customer: c, stats, sales, points } = data;
  const loyalty = await getLoyaltyConfig(ctx.tenantId);
  const tz = ctx.outlets.find((o) => o.id === ctx.activeOutletId)?.timezone;
  const canSeeSales = can(ctx, "sale.view.all") || can(ctx, "sale.view.own");

  return (
    <div className="grid gap-6">
      <Button variant="ghost" size="sm" asChild className="w-fit"><Link href="/customers"><ArrowLeftIcon /> Semua pelanggan</Link></Button>
      <PageHeader title={c.name} description={c.phone ?? "Tanpa nomor HP"} actions={can(ctx, "customer.manage") && <DeleteCustomer id={c.id} name={c.name} />} />
      <div className={loyalty.enabled || c.points ? "grid gap-4 sm:grid-cols-2 lg:grid-cols-4" : "grid gap-4 sm:grid-cols-3"}>
        {(loyalty.enabled || c.points !== 0) && (
          <StatCard label="Poin" value={`${c.points} poin`} hint={`Senilai ${formatRupiah(loyalty.pointValue.times(c.points))}`} icon={GiftIcon} />
        )}
        <StatCard label="Jumlah transaksi" value={String(stats.count)} icon={ReceiptIcon} />
        <StatCard label="Total belanja" value={formatRupiah(stats.spend)} hint="Setelah refund" icon={ShoppingBagIcon} />
        <StatCard label="Belum dibayar" value={formatRupiah(stats.due)} icon={WalletIcon} />
      </div>
      {Number(stats.due) > 0 && can(ctx, "receivable.manage") && (
        <Button variant="outline" asChild className="w-fit"><Link href={`/receivables?customer=${c.id}`}>Lihat dan lunasi piutang {c.name}</Link></Button>
      )}
      <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
        <CustomerForm canEdit={can(ctx, "customer.manage")} initial={{ id: c.id, name: c.name, phone: c.phone ?? "", email: c.email ?? "", address: c.address ?? "", note: c.note ?? "" }} />
        <Card className="h-fit">
          <CardHeader><CardTitle>Riwayat belanja</CardTitle></CardHeader>
          <CardContent className="px-0">
            {sales.length === 0 ? <p className="px-6 text-sm text-muted-foreground">Belum ada transaksi.</p> : (
              <Table>
                <TableHeader>
                  <TableRow><TableHead className="pl-6">Nomor</TableHead><TableHead>Waktu</TableHead><TableHead className="text-right">Total</TableHead><TableHead className="pr-6">Status</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {sales.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell className="pl-6">{canSeeSales ? <Link href={`/transactions/${s.id}`} className="hover:underline">{s.number}</Link> : s.number}<div className="text-xs text-muted-foreground">{s.outlet.name}</div></TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">{formatDateTime(s.createdAt, s.outlet.timezone)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatRupiah(s.total)}</TableCell>
                      <TableCell className="pr-6"><SaleStatusBadge status={s.status} paymentStatus={s.paymentStatus} /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
      {(loyalty.enabled || points.length > 0) && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle>Riwayat poin</CardTitle>
            {can(ctx, "customer.manage") && <AdjustPoints customerId={c.id} />}
          </CardHeader>
          <CardContent className="px-0">
            {points.length === 0 ? <p className="px-6 text-sm text-muted-foreground">Belum ada poin. Poin didapat dari belanja dengan pelanggan ini dipilih di kasir.</p> : (
              <Table>
                <TableHeader>
                  <TableRow><TableHead className="pl-6">Waktu</TableHead><TableHead>Jenis</TableHead><TableHead>Keterangan</TableHead><TableHead className="text-right">Poin</TableHead><TableHead className="pr-6 text-right">Saldo</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {points.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell className="whitespace-nowrap pl-6 text-muted-foreground">{formatDateTime(p.createdAt, tz)}</TableCell>
                      <TableCell>{LOYALTY_TYPE_LABELS[p.type]}</TableCell>
                      <TableCell className="text-muted-foreground">{p.note}</TableCell>
                      <TableCell className={`text-right tabular-nums ${p.points < 0 ? "text-destructive" : "text-success"}`}>{p.points > 0 ? `+${p.points}` : p.points}</TableCell>
                      <TableCell className="pr-6 text-right tabular-nums">{p.balanceAfter}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
