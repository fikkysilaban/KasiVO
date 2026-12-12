import { z } from "zod";
import { optionalText, quantityString, rupiahString } from "@/lib/zod-helpers";

export const PAYMENT_METHODS = {
  CASH: "Tunai",
  QRIS: "QRIS",
  EWALLET: "E-wallet",
  CARD: "Kartu debit/kredit",
  BANK_TRANSFER: "Transfer bank",
  OTHER: "Lainnya",
} as const;

/** Labels for stored payment methods (same set the cashier can choose). */
export const PAYMENT_LABELS = PAYMENT_METHODS;

const discount = z
  .object({ type: z.enum(["PERCENT", "FIXED"]), value: rupiahString("Diskon") })
  .nullable()
  .optional()
  .transform((d) => (d && Number(d.value) > 0 ? d : null));

export const checkoutSchema = z.object({
  idempotencyKey: z.string().regex(/^[A-Za-z0-9-]{16,64}$/, "Kunci transaksi tidak valid"),
  items: z
    .array(z.object({ variantId: z.string().min(1), quantity: quantityString("Jumlah"), discount, note: optionalText(200) }))
    .min(1, "Keranjang masih kosong")
    .max(200, "Maksimal 200 baris per transaksi"),
  discount,
  payments: z
    .array(
      z.object({
        method: z.enum(Object.keys(PAYMENT_METHODS) as [keyof typeof PAYMENT_METHODS, ...(keyof typeof PAYMENT_METHODS)[]]),
        amount: rupiahString("Nominal").optional(),
        tendered: rupiahString("Uang diterima").optional(),
        reference: optionalText(100),
        /** Dynamic QRIS paid through the store's gateway (QRIS only). */
        gatewayPaymentId: z.string().min(1).max(64).optional(),
      }),
    )
    .max(5),
  note: optionalText(500),
  customerId: z.string().min(1).max(64).nullable().optional(),
  /** Bayar nanti (kasbon): the sale may be unpaid or partly paid; needs a customer. */
  payLater: z.boolean().optional().default(false),
  /** Loyalty points the customer redeems as a discount on this sale. */
  redeemPoints: z.coerce.number().int("Poin harus bilangan bulat").min(0).max(10_000_000).optional().default(0),
  /** Supervisor PIN approving a discount above the cashier limit. */
  approvalPin: z.string().regex(/^\d{6}$/, "PIN harus 6 angka").optional(),
}).superRefine((v, c) => {
  if (!v.payLater && v.payments.length === 0) c.addIssue({ code: "custom", path: ["payments"], message: "Pilih metode pembayaran" });
  if (v.payLater && !v.customerId) c.addIssue({ code: "custom", path: ["customerId"], message: "Pilih pelanggan untuk transaksi bayar nanti" });
  const gw = v.payments.filter((p) => p.gatewayPaymentId);
  if (gw.length > 1) c.addIssue({ code: "custom", path: ["payments"], message: "Hanya satu pembayaran QRIS dinamis per transaksi" });
  if (gw.some((p) => p.method !== "QRIS")) c.addIssue({ code: "custom", path: ["payments"], message: "Pembayaran gateway hanya untuk QRIS" });
  if (v.redeemPoints > 0 && !v.customerId) c.addIssue({ code: "custom", path: ["redeemPoints"], message: "Pilih pelanggan untuk menukar poin" });
});

export type CheckoutInput = z.infer<typeof checkoutSchema>;

export const voidSchema = z.object({ saleId: z.string().min(1), reason: z.string().trim().min(5, "Alasan minimal 5 karakter").max(300) });

export const refundSchema = z.object({
  saleId: z.string().min(1),
  idempotencyKey: z.string().regex(/^[A-Za-z0-9-]{16,64}$/, "Kunci transaksi tidak valid"),
  reason: z.string().trim().min(5, "Alasan minimal 5 karakter").max(300),
  method: z.enum(Object.keys(PAYMENT_METHODS) as [keyof typeof PAYMENT_METHODS, ...(keyof typeof PAYMENT_METHODS)[]]),
  restock: z.boolean().default(true),
  items: z
    .array(z.object({ saleItemId: z.string().min(1), quantity: quantityString("Jumlah refund") }))
    .min(1, "Pilih minimal satu barang yang dikembalikan"),
});

export type RefundInput = z.infer<typeof refundSchema>;

/** Settlement of a pay-later sale (piutang). */
export const salePaymentSchema = z.object({
  saleId: z.string().min(1),
  idempotencyKey: z.string().regex(/^[A-Za-z0-9-]{16,64}$/, "Kunci transaksi tidak valid"),
  method: z.enum(Object.keys(PAYMENT_METHODS) as [keyof typeof PAYMENT_METHODS, ...(keyof typeof PAYMENT_METHODS)[]]),
  amount: rupiahString("Nominal"),
  reference: optionalText(100),
  note: optionalText(300),
});
export type SalePaymentInput = z.infer<typeof salePaymentSchema>;
