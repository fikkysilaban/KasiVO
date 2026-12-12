import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftRightIcon, ArrowDownLeftIcon, ArrowUpRightIcon, PlusIcon } from "lucide-react";
import { requireContext, can } from "@/lib/session";
import { formatDateTime } from "@/lib/time";
import { listTransfers } from "@/modules/transfers/queries";
import { TRANSFER_STATUS_LABELS } from "@/modules/transfers/schemas";
import type { StockTransferStatus } from "@/generated/prisma/client";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { EmptyState } from "@/components/shared/empty-state";
import { selectClass } from "@/components/shared/form-classes";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Pager } from "../inventory/_components/pager";
import { TransferStatusBadge } from "./status-badge";

export const metadata: Metadata = { title: "Transfer Stok" };

export default async function TransfersPage({ searchParams }: PageProps<"/transfers">) {
  const ctx = await requireContext();
  if (!can(ctx, "inventory.view")) return <Forbidden />;
  const sp = await searchParams;
  const direction = (["in", "out"] as const).find((d) => d === sp.direction);
  const status = (Object.keys(TRANSFER_STATUS_LABELS) as StockTransferStatus[]).find((s) => s === sp.status);
  const page = Number.parseInt(String(sp.page ?? "1"), 10) || 1;
  const { rows, total, pages, incoming } = await listTransfers(ctx, { direction, status, page });
  const outlet = ctx.outlets.find((o) => o.id === ctx.activeOutletId);
  const canManage = can(ctx, "inventory.manage");

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Transfer Stok"
        description={`Kirim dan terima barang antar outlet. Outlet aktif: ${outlet?.name} · ${total} transfer`}
        actions={canManage && <Button asChild><Link href="/transfers/new"><PlusIcon /> Kirim stok</Link></Button>}
      />
      {incoming > 0 && (
        <Alert>
          <ArrowDownLeftIcon />
          <AlertTitle>{incoming} transfer menunggu diterima di {outlet?.name}</AlertTitle>
          <AlertDescription>Buka transfernya, cocokkan barang yang datang, lalu tekan Terima barang.</AlertDescription>
        </Alert>
      )}
      <form className="flex flex-wrap gap-2">
        <select name="direction" defaultValue={direction ?? ""} className={`${selectClass} sm:w-48`} aria-label="Arah transfer">
          <option value="">Masuk & keluar</option>
          <option value="in">Masuk ke outlet ini</option>
          <option value="out">Keluar dari outlet ini</option>
        </select>
        <select name="status" defaultValue={status ?? ""} className={`${selectClass} sm:w-48`} aria-label="Status transfer">
          <option value="">Semua status</option>
          {Object.entries(TRANSFER_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <Button type="submit" variant="secondary">Terapkan</Button>
      </form>
      <Card className="py-0">
        <CardContent className="px-0">
          {rows.length === 0 ? (
            <EmptyState icon={ArrowLeftRightIcon} className="m-5" title="Belum ada transfer stok"
              description={ctx.outlets.length > 1 || canManage ? "Kirim stok dari outlet ini ke outlet lain. Stok berkurang saat dikirim dan bertambah di tujuan saat diterima." : undefined} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Nomor</TableHead>
                  <TableHead>Arah</TableHead>
                  <TableHead>Dikirim</TableHead>
                  <TableHead className="pr-5">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((t) => {
                  const out = t.fromOutletId === ctx.activeOutletId;
                  return (
                    <TableRow key={t.id}>
                      <TableCell className="pl-5">
                        <Link href={`/transfers/${t.id}`} className="font-medium hover:underline">{t.number}</Link>
                        <div className="text-xs text-muted-foreground">{t._count.items} barang</div>
                      </TableCell>
                      <TableCell>
                        <span className="inline-flex items-center gap-1.5">
                          {out ? <ArrowUpRightIcon className="size-4 text-muted-foreground" /> : <ArrowDownLeftIcon className="size-4 text-muted-foreground" />}
                          {out ? `Ke ${t.toOutlet.name}` : `Dari ${t.fromOutlet.name}`}
                        </span>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">{formatDateTime(t.sentAt)}</TableCell>
                      <TableCell className="pr-5"><TransferStatusBadge status={t.status} /></TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      <Pager page={page} pages={pages} params={{ direction, status }} />
    </div>
  );
}
