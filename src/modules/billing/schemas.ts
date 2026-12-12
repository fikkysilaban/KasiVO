import { z } from "zod";
import { PLAN_KEYS } from "./plans";

export const createInvoiceSchema = z.object({
  planKey: z.enum(PLAN_KEYS as [string, ...string[]], { message: "Pilih paket" }),
  months: z.coerce.number().pipe(z.union([z.literal(1), z.literal(12)], { message: "Pilih periode" })),
});

export const INVOICE_STATUS_LABELS = { PENDING: "Menunggu pembayaran", PAID: "Lunas", EXPIRED: "Kedaluwarsa", CANCELLED: "Dibatalkan" } as const;
