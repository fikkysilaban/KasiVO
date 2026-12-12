import Link from "next/link";
import type { AppContext } from "@/lib/session";
import { formatDateTime } from "@/lib/time";

/** Shown on every page when the trial is ending, in the grace period, or after the subscription lapsed. */
export function BillingBanner({ billing, canManage }: { billing: AppContext["billing"]; canManage: boolean }) {
  let text: string | null = null;
  let tone = "bg-warning/10 text-warning";
  if (billing.state === "expired" && !billing.readOnly) {
    text = "Masa langganan berakhir. Toko belum dikunci karena pembayaran online KasiVO belum aktif.";
  } else if (billing.state === "expired") {
    text = "Masa langganan berakhir. Data tetap aman dan bisa dilihat, tetapi transaksi dan perubahan dikunci.";
    tone = "bg-destructive/10 text-destructive";
  } else if (billing.state === "grace") {
    text = `Paket ${billing.planName} sudah berakhir. Toko akan terkunci (baca-saja) pada ${formatDateTime(billing.writableUntil)}.`;
  } else if (billing.state === "trial" && billing.daysLeft <= 3) {
    text = `Uji coba gratis berakhir dalam ${billing.daysLeft} hari (${formatDateTime(billing.endsAt)}).`;
  }
  if (!text) return null;
  return (
    <div role="status" data-testid="billing-banner" className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm sm:px-6 ${tone}`}>
      <span>{text}</span>
      {canManage ? (
        <Link href="/settings/billing" className="font-medium underline underline-offset-4">Pilih paket</Link>
      ) : (
        <span>Hubungi pemilik usaha untuk memperpanjang.</span>
      )}
    </div>
  );
}
