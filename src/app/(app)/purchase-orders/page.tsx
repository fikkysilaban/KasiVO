import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardListIcon, PlusIcon, SearchIcon } from "lucide-react";
import { requireContext, can } from "@/lib/session";
import { listPurchaseOrders } from "@/modules/purchasing/queries";
import { PO_STATUS_LABELS } from "@/modules/purchasing/schemas";
import type { PurchaseOrderStatus } from "@/generated/prisma/client";
import { formatRupiah } from "@/lib/money";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { EmptyState } from "@/components/shared/empty-state";
import { selectClass } from "@/components/shared/form-classes";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Pager } from "../inventory/_components/pager";
import { PoStatusBadge } from "./po-status-badge";
import { formatDate } from "./format";

export const metadata: Metadata = { title: "Pesanan Pembelian" };

export default async function PurchaseOrdersPage({ searchParams }: PageProps<"/purchase-orders">) {
  const ctx = await requireContext();
  if (!can(ctx, "purchase.manage")) return <Forbidden />;
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : undefined;
  const status = (Object.keys(PO_STATUS_LABELS) as PurchaseOrderStatus[]).find((s) => s === sp.status);
  const page = Number.parseInt(String(sp.page ?? "1"), 10) || 1;
  const { rows, total, pages } = await listPurchaseOrders(ctx, { q, status, page });
  const outlet = ctx.outlets.find((o) => o.id === ctx.activeOutletId)?.name;

  return (
    <div className="grid gap-6">
      <PageHeader title="Pesanan Pembelian (PO)" description={`Outlet ${outlet} · ${total} PO`}
        actions={<>
          {can(ctx, "supplier.manage") && <Button variant="outline" asChild><Link href="/suppliers">Pemasok</Link></Button>}
          <Button asChild><Link href="/purchase-orders/new"><PlusIcon /> Buat PO</Link></Button>
        </>} />
      <form className="flex flex-wrap gap-2" role="search">
        <div className="relative min-w-60 flex-1">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input name="q" defaultValue={q} placeholder="Cari nomor PO atau pemasok" className="pl-9" aria-label="Cari PO" />
        </div>
        <select name="status" defaultValue={status ?? ""} className={`${selectClass} sm:w-48`} aria-label="Status PO">
          <option value="">Semua status</option>
          {Object.entries(PO_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <Button type="submit" variant="secondary">Terapkan</Button>
      </form>
      <Card className="py-0">
        <CardContent className="px-0">
          {rows.length === 0 ? (
            <EmptyState icon={ClipboardListIcon} className="m-5" title="Belum ada PO" description="Buat PO ke pemasok, lalu catat penerimaan barang saat datang. Stok dan harga modal ikut diperbarui." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Nomor</TableHead>
                  <TableHead>Pemasok</TableHead>
                  <TableHead>Tanggal</TableHead>
                  <TableHead>Perkiraan tiba</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="pr-5">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="pl-5"><Link href={`/purchase-orders/${p.id}`} className="font-medium hover:underline">{p.number}</Link><div className="text-xs text-muted-foreground">{p._count.items} barang</div></TableCell>
                    <TableCell>{p.supplier.name}</TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{formatDate(p.orderDate)}</TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{formatDate(p.expectedAt)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatRupiah(p.total)}</TableCell>
                    <TableCell className="pr-5"><PoStatusBadge status={p.status} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      <Pager page={page} pages={pages} params={{ q, status }} />
    </div>
  );
}
