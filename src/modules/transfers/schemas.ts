import { z } from "zod";
import { optionalText, quantityString } from "@/lib/zod-helpers";

export const TRANSFER_STATUS_LABELS = { SENT: "Dalam pengiriman", RECEIVED: "Diterima", CANCELLED: "Dibatalkan" } as const;

const key = z.string().regex(/^[A-Za-z0-9-]{16,64}$/, "Kunci tidak valid");

export const transferSchema = z
  .object({
    toOutletId: z.string().min(1, "Pilih outlet tujuan"),
    note: optionalText(500),
    key,
    lines: z
      .array(z.object({ variantId: z.string().min(1), quantity: quantityString("Jumlah") }))
      .min(1, "Tambahkan minimal satu produk")
      .max(200),
  })
  .superRefine((d, ctx) => {
    const ids = d.lines.map((l) => l.variantId);
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", path: ["lines"], message: "Produk yang sama tidak boleh dimasukkan dua kali" });
  });
export type TransferInput = z.infer<typeof transferSchema>;

export const receiveTransferSchema = z.object({
  transferId: z.string().min(1),
  note: optionalText(500),
  lines: z.array(z.object({ itemId: z.string().min(1), quantity: quantityString("Jumlah diterima", { allowZero: true }) })).min(1).max(200),
});
export type ReceiveTransferInput = z.infer<typeof receiveTransferSchema>;
