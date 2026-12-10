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
      }),
    )
    .min(1, "Pilih metode pembayaran")
    .max(5),
  note: optionalText(500),
  customerId: z.string().min(1).max(64).nullable().optional(),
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
