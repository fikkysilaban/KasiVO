import type { Metadata } from "next";
import { requireContext, can } from "@/lib/session";
import { getBillingOverview } from "@/modules/billing/queries";
import { GRACE_DAYS, LIMIT_LABELS, PLANS, PLAN_KEYS, type LimitKind } from "@/modules/billing/plans";
import { INVOICE_STATUS_LABELS } from "@/modules/billing/schemas";
import { formatDateTime } from "@/lib/time";
import { formatRupiah } from "@/lib/money";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PlanPicker } from "./plan-picker";
import { InvoiceActions } from "./invoice-actions";

export const metadata: Metadata = { title: "Langganan" };

const STATE_BADGE = {
  trial: <Badge variant="secondary">Masa uji coba</Badge>,
  active: <Badge variant="success">Aktif</Badge>,
  grace: <Badge variant="warning">Masa tenggang</Badge>,
  expired: <Badge variant="destructive">Berakhir</Badge>,
} as const;

export default async function BillingPage() {
  const ctx = await requireContext();
  if (!can(ctx, "billing.manage")) return <Forbidden />;
  const { access, usage, invoices, provider } = await getBillingOverview(ctx);
  const plans = PLAN_KEYS.map((k) => PLANS[k]);

  return (
    <div className="grid gap-6">
      <PageHeader title="Langganan" description="Paket, batas pemakaian, dan tagihan KasiVO. Data Anda tidak pernah dihapus, termasuk saat langganan berakhir." />

      {access.state === "expired" && provider && (
        <Alert variant="destructive">
          <AlertTitle>Masa langganan berakhir</AlertTitle>
          <AlertDescription>Semua data tetap aman dan bisa dilihat serta diekspor. Transaksi dan perubahan data dikunci sampai langganan diperpanjang.</AlertDescription>
        </Alert>
      )}
      {access.state === "grace" && (
        <Alert>
          <AlertTitle>Masa tenggang</AlertTitle>
          <AlertDescription>Paket berakhir pada {formatDateTime(access.endsAt)}. Toko masih bisa dipakai sampai {formatDateTime(access.writableUntil)} ({GRACE_DAYS} hari tenggang). Perpanjang agar tidak terkunci.</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2">Paket {access.plan.name} {STATE_BADGE[access.state]}</CardTitle>
          <CardDescription>
            {access.state === "trial" && `Uji coba gratis berakhir ${formatDateTime(access.endsAt)} (${access.daysLeft} hari lagi).`}
            {access.state === "active" && `Aktif sampai ${formatDateTime(access.endsAt)} (${access.daysLeft} hari lagi).`}
            {access.state === "grace" && `Berakhir ${formatDateTime(access.endsAt)}.`}
            {access.state === "expired" && `Berakhir ${formatDateTime(access.endsAt)}.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          {(Object.keys(usage) as LimitKind[]).map((k) => {
            const limit = access.plan.limits[k];
            const pct = limit ? Math.min(100, Math.round((usage[k] / limit) * 100)) : 0;
            return (
              <div key={k} className="grid gap-1.5" data-testid={`usage-${k}`}>
                <div className="flex justify-between text-sm">
                  <span className="capitalize">{LIMIT_LABELS[k]} aktif</span>
                  <span className="tabular-nums text-muted-foreground">{usage[k].toLocaleString("id-ID")} / {limit === null ? "tanpa batas" : limit.toLocaleString("id-ID")}</span>
                </div>
                <div className="h-2 rounded-full bg-muted" aria-hidden>
                  <div className={`h-2 rounded-full ${pct >= 100 ? "bg-destructive" : pct >= 80 ? "bg-warning" : "bg-primary"}`} style={{ width: `${limit === null ? 0 : pct}%` }} />
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {!provider && (
        <Alert>
          <AlertTitle>Pembayaran online belum aktif</AlertTitle>
          <AlertDescription>KasiVO belum menyambungkan gateway pembayaran untuk tagihan langganan, jadi paket belum bisa dibayar dari sini.</AlertDescription>
        </Alert>
      )}

      <PlanPicker
        plans={plans.map((p) => ({ key: p.key, name: p.name, tagline: p.tagline, monthlyPrice: p.monthlyPrice, limits: p.limits, features: p.features }))}
        currentKey={access.state === "trial" ? null : access.plan.key}
        usage={usage}
        payable={Boolean(provider)}
      />

      <Card>
        <CardHeader>
          <CardTitle>Riwayat tagihan</CardTitle>
          <CardDescription>Tautan pembayaran berlaku 24 jam. Status diperbarui otomatis setelah pembayaran diterima.</CardDescription>
        </CardHeader>
        <CardContent>
          {invoices.length === 0 ? (
            <p className="text-sm text-muted-foreground">Belum ada tagihan.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nomor</TableHead>
                  <TableHead>Paket</TableHead>
                  <TableHead className="text-right">Jumlah</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Periode</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoices.map((i) => (
                  <TableRow key={i.id}>
                    <TableCell className="font-mono text-xs">{i.number}<div className="text-muted-foreground">{formatDateTime(i.createdAt)}</div></TableCell>
                    <TableCell>{PLANS[i.planKey as keyof typeof PLANS]?.name ?? i.planKey} · {i.months === 12 ? "1 tahun" : "1 bulan"}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatRupiah(i.amount)}</TableCell>
                    <TableCell>
                      <Badge variant={i.status === "PAID" ? "success" : i.status === "PENDING" ? "warning" : "outline"}>{INVOICE_STATUS_LABELS[i.status]}</Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {i.periodEnd ? `s.d. ${formatDateTime(i.periodEnd)}` : i.status === "PENDING" ? `Bayar sebelum ${formatDateTime(i.expiresAt)}` : "-"}
                    </TableCell>
                    <TableCell className="text-right">
                      {i.status === "PENDING" && <InvoiceActions id={i.id} url={i.paymentUrl} />}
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
