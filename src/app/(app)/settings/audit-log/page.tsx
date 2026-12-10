import type { Metadata } from "next";
import Link from "next/link";
import { ScrollTextIcon } from "lucide-react";
import { requireContext, can } from "@/lib/session";
import { listAuditLogs, ACTION_LABELS } from "@/modules/audit/queries";
import { formatDateTime } from "@/lib/time";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata: Metadata = { title: "Log Aktivitas" };

export default async function AuditLogPage({ searchParams }: PageProps<"/settings/audit-log">) {
  const ctx = await requireContext();
  if (!can(ctx, "audit.view")) return <Forbidden />;
  const sp = await searchParams;
  const page = Math.max(1, Number.parseInt(String(sp.page ?? "1"), 10) || 1);
  const { rows, pages, total } = await listAuditLogs(ctx.tenantId, page);
  const tz = ctx.outlets.find((o) => o.id === ctx.activeOutletId)?.timezone;

  return (
    <div className="grid gap-6">
      <PageHeader title="Log Aktivitas" description={`Catatan tindakan penting di usaha Anda. ${total} entri, tidak dapat diubah atau dihapus.`} />
      <Card className="py-0">
        <CardContent className="px-0">
          {rows.length === 0 ? (
            <EmptyState icon={ScrollTextIcon} title="Belum ada aktivitas" className="m-5" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Waktu</TableHead>
                  <TableHead>Pengguna</TableHead>
                  <TableHead>Aktivitas</TableHead>
                  <TableHead>Objek</TableHead>
                  <TableHead className="pr-5">Alamat IP</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="pl-5 text-muted-foreground">{formatDateTime(r.createdAt, tz)}</TableCell>
                    <TableCell>{r.actor?.user.name ?? "Sistem"}</TableCell>
                    <TableCell>{ACTION_LABELS[r.action] ?? r.action}</TableCell>
                    <TableCell className="text-muted-foreground">{r.entityType ?? "-"}</TableCell>
                    <TableCell className="pr-5 text-muted-foreground">{r.ipAddress ?? "-"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      {pages > 1 && (
        <div className="flex items-center justify-end gap-2 text-sm">
          <span className="text-muted-foreground">
            Halaman {page} dari {pages}
          </span>
          <Button variant="outline" size="sm" asChild disabled={page <= 1}>
            <Link href={`?page=${page - 1}`} aria-disabled={page <= 1} className={page <= 1 ? "pointer-events-none opacity-50" : ""}>Sebelumnya</Link>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link href={`?page=${page + 1}`} aria-disabled={page >= pages} className={page >= pages ? "pointer-events-none opacity-50" : ""}>Berikutnya</Link>
          </Button>
        </div>
      )}
    </div>
  );
}
