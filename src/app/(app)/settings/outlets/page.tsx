import type { Metadata } from "next";
import { MapPinIcon } from "lucide-react";
import { requireContext, can } from "@/lib/session";
import { listOutlets } from "@/modules/outlets/queries";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { OutletSheet, OutletActiveButton } from "./outlet-sheet";

export const metadata: Metadata = { title: "Outlet" };

const TAX = { NONE: "Tanpa pajak", EXCLUSIVE: "Belum termasuk harga", INCLUSIVE: "Sudah termasuk harga" } as const;

export default async function OutletsPage() {
  const ctx = await requireContext();
  if (!can(ctx, "settings.view")) return <Forbidden />;
  const outlets = await listOutlets(ctx);
  const canManage = can(ctx, "settings.manage");
  const active = outlets.filter((o) => o.isActive).length;
  return (
    <div className="grid gap-6">
      <PageHeader
        title="Outlet"
        description={`${active} outlet aktif. Setiap outlet punya stok, kasir, shift, dan nomor transaksi sendiri.`}
        actions={canManage && <OutletSheet mode="new" />}
      />
      <Card className="py-0">
        <CardContent className="px-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-5">Outlet</TableHead>
                <TableHead>Kode</TableHead>
                <TableHead>Pajak</TableHead>
                <TableHead className="text-right">Karyawan</TableHead>
                <TableHead>Status</TableHead>
                {canManage && <TableHead className="pr-5 text-right">Aksi</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {outlets.map((o) => (
                <TableRow key={o.id}>
                  <TableCell className="pl-5">
                    <div className="flex items-center gap-2 font-medium">
                      <MapPinIcon className="size-4 text-muted-foreground" /> {o.name}
                      {o.id === ctx.activeOutletId && <Badge variant="outline">Sedang dipakai</Badge>}
                    </div>
                    {o.address && <div className="text-xs text-muted-foreground">{o.address}</div>}
                  </TableCell>
                  <TableCell className="font-mono text-xs">{o.code}</TableCell>
                  <TableCell className="text-sm">
                    {o.taxMode === "NONE" ? TAX.NONE : `${o.taxName} ${Number(o.taxRate)}% · ${TAX[o.taxMode]}`}
                  </TableCell>
                  <TableCell className="text-right">{o.memberCount}</TableCell>
                  <TableCell>{o.isActive ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Nonaktif</Badge>}</TableCell>
                  {canManage && (
                    <TableCell className="pr-5">
                      <div className="flex justify-end gap-2">
                        <OutletSheet
                          mode="edit"
                          initial={{
                            id: o.id, name: o.name, code: o.code, address: o.address ?? "", phone: o.phone ?? "", timezone: o.timezone,
                            taxMode: o.taxMode, taxName: o.taxName ?? "PPN", taxRate: String(Number(o.taxRate)), serviceChargeRate: String(Number(o.serviceChargeRate)),
                          }}
                        />
                        <OutletActiveButton id={o.id} name={o.name} active={o.isActive} />
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <p className="text-sm text-muted-foreground">
        Atur karyawan mana yang boleh bekerja di outlet tertentu lewat menu Karyawan & Akses. Outlet tidak bisa dihapus agar riwayat transaksinya tetap utuh. Nonaktifkan saja jika sudah tidak dipakai.
      </p>
    </div>
  );
}
