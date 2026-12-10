import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardListIcon } from "lucide-react";
import { requireContext, can } from "@/lib/session";
import { getCurrentShift, listShifts } from "@/modules/shifts/queries";
import { formatRupiah } from "@/lib/money";
import { formatDateTime } from "@/lib/time";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CloseShiftForm } from "./close-shift-form";

export const metadata: Metadata = { title: "Shift Kasir" };

export default async function ShiftsPage() {
  const ctx = await requireContext();
  if (!can(ctx, "pos.sale.create") && !can(ctx, "shift.manage")) return <Forbidden />;
  const [current, shifts] = await Promise.all([can(ctx, "pos.sale.create") ? getCurrentShift(ctx) : null, listShifts(ctx)]);
  const tz = ctx.outlets.find((o) => o.id === ctx.activeOutletId)?.timezone;
  const diff = (d: { toString(): string } | null) => {
    if (d == null) return "-";
    const n = Number(d.toString());
    return <span className={n < 0 ? "text-destructive" : n > 0 ? "text-success" : ""}>{n > 0 ? "+" : ""}{formatRupiah(d)}</span>;
  };

  return (
    <div className="grid gap-6">
      <PageHeader title="Shift Kasir" description="Buka shift sebelum berjualan, tutup dengan menghitung uang di laci." />
      {current ? (
        <Card>
          <CardHeader>
            <CardTitle>Shift Anda sedang berjalan</CardTitle>
            <CardDescription>Dibuka {formatDateTime(current.openedAt, tz)}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-6 md:grid-cols-2">
            <dl className="grid gap-1 text-sm">
              <div className="flex justify-between"><dt className="text-muted-foreground">Modal awal</dt><dd>{formatRupiah(current.openingCash)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Transaksi</dt><dd>{current.salesCount} · {formatRupiah(current.salesTotal)}</dd></div>
              <div className="flex justify-between font-semibold"><dt>Seharusnya di laci</dt><dd>{formatRupiah(current.expected)}</dd></div>
              <p className="mt-2 text-xs text-muted-foreground">Uang tunai = modal awal + penjualan tunai − refund tunai. Pembayaran non-tunai tidak masuk laci.</p>
            </dl>
            <CloseShiftForm shiftId={current.id} />
          </CardContent>
        </Card>
      ) : can(ctx, "pos.sale.create") ? (
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">Anda belum membuka shift di outlet ini.</p>
            <Button asChild><Link href="/pos">Buka shift di Kasir</Link></Button>
          </CardContent>
        </Card>
      ) : null}

      <Card className="py-0">
        <CardContent className="px-0">
          {shifts.length === 0 ? (
            <EmptyState icon={ClipboardListIcon} className="m-5" title="Belum ada shift" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Kasir</TableHead>
                  <TableHead>Dibuka</TableHead>
                  <TableHead>Ditutup</TableHead>
                  <TableHead className="text-right">Transaksi</TableHead>
                  <TableHead className="text-right">Seharusnya</TableHead>
                  <TableHead className="text-right">Dihitung</TableHead>
                  <TableHead className="pr-5 text-right">Selisih</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shifts.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="pl-5">{s.cashier.user.name}{s.note && <div className="max-w-48 truncate text-xs text-muted-foreground" title={s.note}>{s.note}</div>}</TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{formatDateTime(s.openedAt, tz)}</TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{s.closedAt ? formatDateTime(s.closedAt, tz) : <Badge variant="success">Berjalan</Badge>}</TableCell>
                    <TableCell className="text-right tabular-nums">{s._count.sales}</TableCell>
                    <TableCell className="text-right tabular-nums">{s.expectedCash ? formatRupiah(s.expectedCash) : "-"}</TableCell>
                    <TableCell className="text-right tabular-nums">{s.countedCash ? formatRupiah(s.countedCash) : "-"}</TableCell>
                    <TableCell className="pr-5 text-right tabular-nums">
                      {s.status === "OPEN" && can(ctx, "shift.manage") && s.cashierId !== ctx.membershipId ? <CloseShiftForm shiftId={s.id} compact /> : diff(s.difference)}
                    </TableCell>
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
