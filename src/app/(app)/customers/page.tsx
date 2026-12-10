import type { Metadata } from "next";
import Link from "next/link";
import { PlusIcon, SearchIcon, UsersRoundIcon } from "lucide-react";
import { requireContext, can } from "@/lib/session";
import { listCustomers } from "@/modules/customers/queries";
import { formatRupiah } from "@/lib/money";
import { formatDateTime } from "@/lib/time";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Pager } from "../inventory/_components/pager";

export const metadata: Metadata = { title: "Pelanggan" };

export default async function CustomersPage({ searchParams }: PageProps<"/customers">) {
  const ctx = await requireContext();
  if (!can(ctx, "customer.view")) return <Forbidden />;
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : undefined;
  const page = Number.parseInt(String(sp.page ?? "1"), 10) || 1;
  const { rows, total, pages } = await listCustomers(ctx.tenantId, { q, page });
  const tz = ctx.outlets.find((o) => o.id === ctx.activeOutletId)?.timezone;

  return (
    <div className="grid gap-6">
      <PageHeader title="Pelanggan" description={`${total} pelanggan`}
        actions={can(ctx, "customer.manage") && <Button asChild><Link href="/customers/new"><PlusIcon /> Tambah pelanggan</Link></Button>} />
      <form className="flex gap-2" role="search">
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input name="q" defaultValue={q} placeholder="Cari nama, nomor HP, atau email" className="pl-9" aria-label="Cari pelanggan" />
        </div>
        <Button type="submit" variant="secondary">Cari</Button>
      </form>
      <Card className="py-0">
        <CardContent className="px-0">
          {rows.length === 0 ? (
            <EmptyState icon={UsersRoundIcon} className="m-5" title={q ? "Tidak ada pelanggan yang cocok" : "Belum ada pelanggan"} description={q ? undefined : "Tambahkan di sini atau langsung dari layar Kasir."} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Nama</TableHead>
                  <TableHead>Nomor HP</TableHead>
                  <TableHead className="text-right">Transaksi</TableHead>
                  <TableHead className="text-right">Total belanja</TableHead>
                  <TableHead className="text-right">Belum dibayar</TableHead>
                  <TableHead className="pr-5">Terakhir belanja</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="pl-5"><Link href={`/customers/${c.id}`} className="font-medium hover:underline">{c.name}</Link>{c.email && <div className="text-xs text-muted-foreground">{c.email}</div>}</TableCell>
                    <TableCell className="text-muted-foreground">{c.phone ?? "-"}</TableCell>
                    <TableCell className="text-right tabular-nums">{c.count}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatRupiah(c.spend)}</TableCell>
                    <TableCell className={`text-right tabular-nums ${Number(c.due) > 0 ? "font-medium text-warning" : "text-muted-foreground"}`}>{Number(c.due) > 0 ? formatRupiah(c.due) : "-"}</TableCell>
                    <TableCell className="pr-5 text-muted-foreground">{c.last ? formatDateTime(c.last, tz) : "-"}</TableCell>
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
