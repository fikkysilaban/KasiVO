import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, ClipboardListIcon, PlusIcon, WalletIcon } from "lucide-react";
import { requireContext, can } from "@/lib/session";
import { getSupplier } from "@/modules/purchasing/queries";
import { formatRupiah } from "@/lib/money";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { StatCard } from "@/components/shared/stat-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PoStatusBadge } from "../../purchase-orders/po-status-badge";
import { formatDate } from "../../purchase-orders/format";
import { SupplierForm } from "../supplier-form";
import { DeleteSupplier } from "./delete-supplier";

export const metadata: Metadata = { title: "Detail Pemasok" };

export default async function SupplierPage({ params }: PageProps<"/suppliers/[id]">) {
  const ctx = await requireContext();
  if (!can(ctx, "supplier.manage")) return <Forbidden />;
  const { id } = await params;
  const data = await getSupplier(ctx, id);
  if (!data) notFound();
  const { supplier: s, orders, stats } = data;
  const canPo = can(ctx, "purchase.manage");

  return (
    <div className="grid gap-6">
      <Button variant="ghost" size="sm" asChild className="w-fit"><Link href="/suppliers"><ArrowLeftIcon /> Semua pemasok</Link></Button>
      <PageHeader title={s.name} description={[s.contactName, s.phone].filter(Boolean).join(" · ") || "Tanpa kontak"}
        actions={<>
          {canPo && <Button size="sm" asChild><Link href={`/purchase-orders/new?supplier=${s.id}`}><PlusIcon /> Buat PO</Link></Button>}
          <DeleteSupplier id={s.id} name={s.name} />
        </>} />
      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard label="PO diterima" value={String(stats.count)} icon={ClipboardListIcon} />
        <StatCard label="Nilai pembelian" value={formatRupiah(stats.total)} hint="PO yang sudah diterima" icon={WalletIcon} />
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
        <SupplierForm initial={{ id: s.id, name: s.name, contactName: s.contactName ?? "", phone: s.phone ?? "", email: s.email ?? "", address: s.address ?? "", npwp: s.npwp ?? "", note: s.note ?? "" }} />
        <Card className="h-fit">
          <CardHeader><CardTitle>Riwayat PO</CardTitle></CardHeader>
          <CardContent className="px-0">
            {orders.length === 0 ? <p className="px-6 text-sm text-muted-foreground">Belum ada PO.</p> : (
              <Table>
                <TableHeader>
                  <TableRow><TableHead className="pl-6">Nomor</TableHead><TableHead>Tanggal</TableHead><TableHead className="text-right">Total</TableHead><TableHead className="pr-6">Status</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {orders.map((o) => (
                    <TableRow key={o.id}>
                      <TableCell className="pl-6">{canPo ? <Link href={`/purchase-orders/${o.id}`} className="hover:underline">{o.number}</Link> : o.number}<div className="text-xs text-muted-foreground">{o.outlet.name}</div></TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">{formatDate(o.orderDate)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatRupiah(o.total)}</TableCell>
                      <TableCell className="pr-6"><PoStatusBadge status={o.status} /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
