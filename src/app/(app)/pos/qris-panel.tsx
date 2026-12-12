"use client";
import { useEffect, useEffectEvent, useState, useTransition } from "react";
import QRCode from "qrcode";
import { CheckCircle2Icon, Loader2Icon, QrCodeIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cancelQrisAction, createQrisAction, refreshQrisAction } from "@/modules/qris/actions";
import type { QrisPaymentView } from "@/modules/qris/service";
import { formatRupiah } from "@/lib/money";

/**
 * Dynamic QRIS for one payment line: the customer scans, the store's gateway confirms,
 * and only then can the sale be saved. Status comes from the server (webhook or a direct check).
 */
export function QrisPanel({ amount, paidId, onPaid, onReset, test }: {
  amount: number; paidId?: string; onPaid: (id: string, amount: string) => void; onReset: () => void; test: boolean;
}) {
  const [payment, setPayment] = useState<QrisPaymentView | null>(null);
  const [image, setImage] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!payment?.qrString) return;
    let alive = true;
    QRCode.toDataURL(payment.qrString, { margin: 1, width: 280, errorCorrectionLevel: "M" }).then((url) => alive && setImage(url));
    return () => { alive = false; };
  }, [payment?.qrString]);

  const paid = useEffectEvent((id: string, amt: string) => onPaid(id, amt));

  // Poll while the QR is open: every 3 seconds, the server asks the gateway if the webhook has not arrived yet.
  useEffect(() => {
    if (!payment || payment.status !== "PENDING") return;
    const t = setInterval(async () => {
      setNow(Date.now());
      const r = await refreshQrisAction(payment.id).catch(() => null);
      if (r?.ok && r.payment) {
        setPayment(r.payment);
        if (r.payment.status === "PAID") paid(r.payment.id, r.payment.amount);
      }
    }, 3000);
    return () => clearInterval(t);
  }, [payment]);

  if (paidId) {
    return (
      <p className="col-span-2 flex items-center gap-2 rounded-md bg-success/10 p-2 text-sm font-medium text-success" role="status">
        <CheckCircle2Icon className="size-4" /> QRIS {formatRupiah(payment?.amount ?? amount)} sudah dibayar
      </p>
    );
  }

  const create = () => start(async () => {
    const r = await createQrisAction(amount);
    if (!r?.ok || !r.payment) { toast.error(r?.message ?? "Gagal membuat QRIS"); return; }
    setImage(null);
    setPayment(r.payment);
    setNow(Date.now());
    if (r.payment.status === "PAID") onPaid(r.payment.id, r.payment.amount);
  });

  if (!payment || payment.status === "CANCELLED") {
    return (
      <div className="col-span-2 grid gap-1">
        <Button type="button" onClick={create} disabled={pending || !(amount > 0)}>
          {pending ? <Loader2Icon className="animate-spin" /> : <QrCodeIcon />} Tampilkan QRIS {amount > 0 ? formatRupiah(amount) : ""}
        </Button>
        <p className="text-xs text-muted-foreground">QR dinamis dari akun gateway toko. Transaksi tersimpan setelah pembayaran terkonfirmasi.{test ? " Mode uji coba: gunakan simulasi di dashboard gateway." : ""}</p>
      </div>
    );
  }

  const left = Math.max(0, Math.floor((new Date(payment.expiresAt).getTime() - now) / 1000));
  const expired = payment.status === "EXPIRED" || left === 0;
  return (
    <div className="col-span-2 grid justify-items-center gap-2 rounded-md border p-3 text-center" data-testid="qris-panel">
      {expired ? (
        <p className="text-sm text-destructive">QR kedaluwarsa. Buat QR baru.</p>
      ) : image ? (
        // eslint-disable-next-line @next/next/no-img-element -- data URL generated in the browser
        <img src={image} alt={`QRIS ${formatRupiah(payment.amount)}`} width={240} height={240} className="rounded bg-white p-1" />
      ) : (
        <Loader2Icon className="size-8 animate-spin text-muted-foreground" />
      )}
      <div className="text-lg font-semibold tabular-nums">{formatRupiah(payment.amount)}</div>
      {!expired && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
          <Loader2Icon className="size-3 animate-spin" /> Menunggu pembayaran · {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
        </p>
      )}
      <div className="flex gap-2">
        {expired ? (
          <Button type="button" size="sm" onClick={create} disabled={pending}>Buat QR baru</Button>
        ) : (
          <Button type="button" size="sm" variant="outline" disabled={pending}
            onClick={() => start(async () => {
              const r = await refreshQrisAction(payment.id);
              if (r?.ok && r.payment) { setPayment(r.payment); if (r.payment.status === "PAID") onPaid(r.payment.id, r.payment.amount); else toast.info("Belum ada pembayaran"); }
            })}>Cek pembayaran</Button>
        )}
        <Button type="button" size="sm" variant="ghost" disabled={pending}
          onClick={() => start(async () => { await cancelQrisAction(payment.id); setPayment(null); onReset(); })}>Batalkan QR</Button>
      </div>
    </div>
  );
}
