import type { Metadata } from "next";
import Link from "next/link";
import { PlusIcon, SearchIcon, TruckIcon } from "lucide-react";
import { requireContext, can } from "@/lib/session";
import { listSuppliers } from "@/modules/purchasing/queries";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Pager } from "../inventory/_components/pager";

export const metadata: Metadata = { title: "Pemasok" };

export default async function SuppliersPage({ searchParams }: PageProps<"/suppliers">) {
  const ctx = await requireContext();
  if (!can(ctx, "supplier.manage")) return <Forbidden />;
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : undefined;
  const page = Number.parseInt(String(sp.page ?? "1"), 10) || 1;
  const { rows, total, pages } = await listSuppliers(ctx.tenantId, { q, page });

  return (
    <div className="grid gap-6">
      <PageHeader title="Pemasok" description={`${total} pemasok`}
        actions={<>
          {can(ctx, "purchase.manage") && <Button variant="outline" asChild><Link href="/purchase-orders">Pesanan pembelian (PO)</Link></Button>}
          <Button asChild><Link href="/suppliers/new"><PlusIcon /> Tambah pemasok</Link></Button>
        </>} />
      <form className="flex gap-2" role="search">
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input name="q" defaultValue={q} placeholder="Cari nama pemasok, kontak, atau nomor HP" className="pl-9" aria-label="Cari pemasok" />
        </div>
        <Button type="submit" variant="secondary">Cari</Button>
      </form>
      <Card className="py-0">
        <CardContent className="px-0">
          {rows.length === 0 ? (
            <EmptyState icon={TruckIcon} className="m-5" title={q ? "Tidak ada pemasok yang cocok" : "Belum ada pemasok"} description={q ? undefined : "Catat pemasok untuk membuat pesanan pembelian (PO) dan menerima barang."} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Nama</TableHead>
                  <TableHead>Kontak</TableHead>
                  <TableHead>Nomor HP</TableHead>
                  <TableHead className="pr-5">PO aktif</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="pl-5"><Link href={`/suppliers/${s.id}`} className="font-medium hover:underline">{s.name}</Link></TableCell>
                    <TableCell className="text-muted-foreground">{s.contactName ?? "-"}</TableCell>
                    <TableCell className="text-muted-foreground">{s.phone ?? "-"}</TableCell>
                    <TableCell className="pr-5">{s._count.purchaseOrders > 0 ? <Badge variant="warning">{s._count.purchaseOrders} PO</Badge> : <span className="text-muted-foreground">-</span>}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      <Pager page={page} pages={pages} params={{ q }} />
    </div>
  );
}
