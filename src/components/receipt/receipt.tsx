import type { ReceiptData } from "@/modules/receipts/queries";
import { PAYMENT_LABELS } from "@/modules/sales/schemas";
import { formatRupiah } from "@/lib/money";
import { formatDateTime } from "@/lib/time";

const qty = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 3 });

function Line({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className={`flex justify-between gap-2 ${bold ? "font-bold" : ""}`}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

/** Thermal receipt layout (POS-12): monospace, fits 58 mm (≈32 chars) or 80 mm (≈48 chars) paper. */
export function Receipt({ sale, width }: { sale: ReceiptData; width: 58 | 80 }) {
  const s = sale;
  const when = s.completedAt ?? s.createdAt;
  return (
    <article
      className="receipt mx-auto bg-white p-3 font-mono text-black"
      style={{ width: width === 58 ? "58mm" : "80mm", fontSize: width === 58 ? "11px" : "12px", lineHeight: 1.35 }}
      aria-label={`Struk ${s.number}`}
    >
      <header className="text-center">
        <div className="text-[1.15em] font-bold">{s.tenant.name}</div>
        <div>{s.outlet.name}</div>
        {s.outlet.address && <div>{s.outlet.address}</div>}
        {s.outlet.phone && <div>Telp. {s.outlet.phone}</div>}
        {s.tenant.settings?.receiptHeader && <div className="mt-1 whitespace-pre-line">{s.tenant.settings.receiptHeader}</div>}
      </header>
      <hr className="my-2 border-dashed border-black" />
      <div>{s.number}</div>
      <div>{formatDateTime(when, s.outlet.timezone)}</div>
      <div>Kasir: {s.cashier.user.name}</div>
      {s.customer && <div>Pelanggan: {s.customer.name}</div>}
      {s.status === "VOIDED" && <div className="mt-1 text-center font-bold">*** DIBATALKAN ***</div>}
      <hr className="my-2 border-dashed border-black" />
      {s.items.map((i) => (
        <div key={i.id} className="mb-1">
          <div>{i.variantName ? `${i.productName} (${i.variantName})` : i.productName}</div>
          <Line label={`  ${qty.format(Number(i.quantity))} x ${formatRupiah(i.unitPrice)}`} value={formatRupiah(i.quantity.times(i.unitPrice))} />
          {i.discountAmount.greaterThan(0) && <Line label="  Diskon" value={`-${formatRupiah(i.discountAmount)}`} />}
          {i.note && <div>  * {i.note}</div>}
        </div>
      ))}
      <hr className="my-2 border-dashed border-black" />
      <Line label="Subtotal" value={formatRupiah(s.subtotal)} />
      {s.discountAmount.minus(s.pointsDiscount).greaterThan(0) && <Line label="Diskon" value={`-${formatRupiah(s.discountAmount.minus(s.pointsDiscount))}`} />}
      {s.pointsDiscount.greaterThan(0) && <Line label={`Tukar ${s.pointsRedeemed} poin`} value={`-${formatRupiah(s.pointsDiscount)}`} />}
      {s.serviceCharge.greaterThan(0) && <Line label={`Layanan ${Number(s.outlet.serviceChargeRate)}%`} value={formatRupiah(s.serviceCharge)} />}
      {s.taxMode !== "NONE" && s.taxAmount.greaterThan(0) && (
        <Line label={`${s.taxName ?? "Pajak"} ${Number(s.taxRate)}%${s.taxMode === "INCLUSIVE" ? " (termasuk)" : ""}`} value={formatRupiah(s.taxAmount)} />
      )}
      {!s.roundingAmount.isZero() && <Line label="Pembulatan" value={formatRupiah(s.roundingAmount)} />}
      <Line label="TOTAL" value={formatRupiah(s.total)} bold />
      <hr className="my-2 border-dashed border-black" />
      {s.payments.map((p) => (
        <div key={p.id}>
          <Line label={p.idempotencyKey ? `Pelunasan ${PAYMENT_LABELS[p.method]}` : PAYMENT_LABELS[p.method]} value={formatRupiah(p.tendered ?? p.amount)} />
          {p.reference && <div>  Ref: {p.reference}</div>}
        </div>
      ))}
      {s.changeAmount.greaterThan(0) && <Line label="Kembalian" value={formatRupiah(s.changeAmount)} />}
      {s.paymentStatus !== "PAID" && s.status !== "VOIDED" && (
        <Line label={s.paymentStatus === "UNPAID" ? "BELUM DIBAYAR" : "SISA TAGIHAN"} value={formatRupiah(s.total.minus(s.amountPaid).plus(s.changeAmount))} bold />
      )}
      {s.customer && (s.pointsEarned > 0 || s.pointsRedeemed > 0) && s.status !== "VOIDED" && (
        <>
          <hr className="my-2 border-dashed border-black" />
          {s.pointsEarned > 0 && <Line label="Poin didapat" value={`+${s.pointsEarned}`} />}
          <Line label="Saldo poin saat ini" value={String(s.customer.points)} />
        </>
      )}
      <hr className="my-2 border-dashed border-black" />
      <footer className="text-center">
        <div className="whitespace-pre-line">{s.tenant.settings?.receiptFooter ?? "Terima kasih atas kunjungan Anda"}</div>
        <div className="mt-1 text-[0.85em]">KasiVO · Smart Cashier, Smarter Business</div>
      </footer>
    </article>
  );
}
