import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { requireContext, can } from "@/lib/session";
import { getGatewaySettings } from "@/modules/qris/queries";
import { QRIS_STATUS_LABELS } from "@/modules/qris/schemas";
import { formatDateTime } from "@/lib/time";
import { formatRupiah } from "@/lib/money";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { GatewayForm, DisconnectButton, CopyField } from "./gateway-form";

export const metadata: Metadata = { title: "Pembayaran QRIS" };

export default async function PaymentsSettingsPage() {
  const ctx = await requireContext();
  if (!can(ctx, "settings.view")) return <Forbidden />;
  const { gateway, recent } = await getGatewaySettings(ctx.tenantId);
  const h = await headers();
  const origin = process.env.BETTER_AUTH_URL || `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const canEdit = can(ctx, "settings.manage");
  const connected = gateway?.isActive;

  return (
    <div className="grid gap-6">
      <PageHeader title="Pembayaran QRIS" description="Sambungkan akun Xendit milik toko agar kasir bisa menampilkan QRIS dengan nominal otomatis. Uang masuk langsung ke akun toko, bukan ke KasiVO." />

      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2">
            Status QRIS dinamis
            {connected ? <Badge variant="success">Tersambung</Badge> : <Badge variant="outline">Belum tersambung</Badge>}
            {connected && (gateway.isLive ? <Badge>Mode live</Badge> : <Badge variant="warning">Mode uji coba</Badge>)}
          </CardTitle>
          <CardDescription>
            {connected
              ? `Xendit, kunci ${gateway.keyHint}. Diperbarui ${formatDateTime(gateway.updatedAt)}.`
              : "Tanpa gateway, kasir tetap bisa memakai QRIS manual (QR statis toko) dan menandai pembayaran sudah masuk."}
          </CardDescription>
        </CardHeader>
        {gateway && (
          <CardContent className="grid gap-3">
            <CopyField label="URL webhook (tempel di Xendit)" value={`${origin}/api/webhooks/qris/${gateway.webhookKey}`} />
            {connected && canEdit && <DisconnectButton />}
          </CardContent>
        )}
      </Card>

      {canEdit && (
        <div className="grid gap-6 lg:grid-cols-2">
          <GatewayForm connected={Boolean(connected)} />
          <Card>
            <CardHeader>
              <CardTitle>Cara menyambungkan</CardTitle>
              <CardDescription>Butuh akun Xendit atas nama usaha Anda.</CardDescription>
            </CardHeader>
            <CardContent>
              <ol className="grid list-decimal gap-2 pl-5 text-sm">
                <li>Masuk ke dashboard.xendit.co. Untuk mencoba, pakai <b>Mode Uji (Test mode)</b>.</li>
                <li>Buka <b>Settings → API Keys</b>, buat <b>Secret Key</b> dengan izin <b>Money-in: Write</b>. Salin kuncinya.</li>
                <li>Buka <b>Settings → Webhooks</b>, salin <b>Verification Token</b>.</li>
                <li>Tempel keduanya di formulir ini lalu simpan. URL webhook akan muncul di atas.</li>
                <li>Di <b>Settings → Webhooks</b>, isi URL webhook untuk <b>Payment Requests / Payments (payment succeeded)</b> dengan URL dari KasiVO.</li>
                <li>Coba di <Link href="/pos" className="underline">Kasir</Link>: pilih QRIS lalu Tampilkan QRIS. Di mode uji, bayar dengan tombol simulasi di dashboard Xendit.</li>
              </ol>
            </CardContent>
          </Card>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>QRIS terbaru</CardTitle>
          <CardDescription>QR yang dibuat kasir. QRIS yang sudah dibayar tapi belum jadi transaksi akan dipakai otomatis saat kasir membuat QR dengan nominal yang sama.</CardDescription>
        </CardHeader>
        <CardContent>
          {recent.length === 0 ? <p className="text-sm text-muted-foreground">Belum ada QRIS dinamis.</p> : (
            <Table>
              <TableHeader>
                <TableRow><TableHead>Referensi</TableHead><TableHead>Outlet</TableHead><TableHead className="text-right">Nominal</TableHead><TableHead>Status</TableHead><TableHead>Transaksi</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {recent.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-mono text-xs">{r.referenceId}<div className="text-muted-foreground">{formatDateTime(r.createdAt)}</div></TableCell>
                    <TableCell>{r.outlet.name}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatRupiah(r.amount)}</TableCell>
                    <TableCell><Badge variant={r.status === "PAID" ? "success" : r.status === "PENDING" ? "warning" : "outline"}>{QRIS_STATUS_LABELS[r.status]}</Badge></TableCell>
                    <TableCell>{r.saleNumber ? <Link className="underline" href={`/transactions/${r.saleId}`}>{r.saleNumber}</Link> : r.status === "PAID" ? <span className="text-warning">Belum dipakai</span> : "-"}</TableCell>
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
