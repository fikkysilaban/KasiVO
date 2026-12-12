import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheckIcon } from "lucide-react";
import { requireContext, can } from "@/lib/session";
import { listRolesWithPermissions } from "@/modules/roles/queries";
import { groupPermissions } from "@/modules/roles/schemas";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { RoleSheet, DeleteRoleButton } from "./role-sheet";

export const metadata: Metadata = { title: "Peran & Izin" };

export default async function RolesPage() {
  const ctx = await requireContext();
  if (!can(ctx, "employee.manage")) return <Forbidden />;
  const roles = await listRolesWithPermissions(ctx.tenantId);
  const groups = groupPermissions();
  const held = [...ctx.permissions];
  const total = groups.reduce((a, g) => a + g.items.length, 0);
  return (
    <div className="grid gap-6">
      <PageHeader
        title="Peran & Izin"
        description="Peran bawaan tidak bisa diubah. Buat peran sendiri jika butuh kombinasi izin lain, misalnya Kasir Senior yang boleh membatalkan transaksi."
        actions={<>
          <Button variant="outline" asChild><Link href="/settings/users">Karyawan & Akses</Link></Button>
          <RoleSheet mode="new" groups={groups} held={held} />
        </>}
      />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {roles.map((r) => (
          <Card key={r.id}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheckIcon className="size-4 text-muted-foreground" /> {r.name}
                {r.isSystem ? <Badge variant="outline">Bawaan</Badge> : <Badge variant="secondary">Kustom</Badge>}
              </CardTitle>
              <CardDescription>{r.permissions.length} dari {total} izin · {r.members} karyawan</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3">
              <ul className="grid gap-1 text-sm text-muted-foreground">
                {groups.map((g) => {
                  const n = g.items.filter((i) => r.permissions.includes(i.key)).length;
                  return n ? <li key={g.title}>{g.title}: {n === g.items.length ? "semua" : `${n} izin`}</li> : null;
                })}
              </ul>
              <div className="flex flex-wrap gap-2">
                {r.isSystem ? (
                  r.key !== "owner" && (
                    <RoleSheet mode="copy" groups={groups} held={held}
                      initial={{ name: `${r.name} (salinan)`, permissions: r.permissions.filter((p) => ctx.permissions.has(p)) }} />
                  )
                ) : (
                  <>
                    <RoleSheet mode="edit" groups={groups} held={held} initial={{ id: r.id, name: r.name, permissions: r.permissions }} />
                    <DeleteRoleButton id={r.id} name={r.name} />
                  </>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
