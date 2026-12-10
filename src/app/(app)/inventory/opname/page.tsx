import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardCheckIcon, PlusIcon } from "lucide-react";
import { requireContext, can } from "@/lib/session";
import { listAdjustments } from "@/modules/inventory/queries";
import { formatDateTime } from "@/lib/time";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { InventoryTabs } from "../_components/inventory-tabs";

export const metadata: Metadata = { title: "Stok Opname" };

export default async function OpnameListPage() {
  const ctx = await requireContext();
  if (!can(ctx, "inventory.manage")) return <Forbidden />;
  const rows = await listAdjustments(ctx.tenantId, ctx.activeOutletId);
  const tz = ctx.outlets.find((o) => o.id === ctx.activeOutletId)?.timezone;
  return (
    <div className="grid gap-6">
      <PageHeader title="Inventori" description="Stok opname: cocokkan stok di sistem dengan hasil hitung fisik."
        actions={<Button asChild><Link href="/inventory/opname/new"><PlusIcon /> Mulai stok opname</Link></Button>} />
      <InventoryTabs canManage />
      <Card className="py-0">
        <CardContent className="px-0">
          {rows.length === 0 ? (
            <EmptyState icon={ClipboardCheckIcon} className="m-5" title="Belum ada stok opname" description="Lakukan stok opname berkala, misalnya setiap akhir bulan." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Nomor</TableHead>
                  <TableHead>Waktu</TableHead>
                  <TableHead className="text-right">Produk dihitung</TableHead>
                  <TableHead>Oleh</TableHead>
                  <TableHead className="pr-5">Catatan</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="pl-5"><Link href={`/inventory/opname/${r.id}`} className="font-medium hover:underline">{r.number}</Link></TableCell>
                    <TableCell className="text-muted-foreground">{formatDateTime(r.postedAt ?? r.createdAt, tz)}</TableCell>
                    <TableCell className="text-right tabular-nums">{r._count.items}</TableCell>
                    <TableCell>{r.createdBy.user.name}</TableCell>
                    <TableCell className="pr-5 text-muted-foreground">{r.note ?? "-"}</TableCell>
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
