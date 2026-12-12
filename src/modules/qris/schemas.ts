import { z } from "zod";

export const connectGatewaySchema = z.object({
  provider: z.literal("xendit"),
  secretKey: z.string().trim().regex(/^xnd_(development|production)_[A-Za-z0-9]{20,}$/, "Secret key Xendit diawali xnd_development_ atau xnd_production_"),
  callbackToken: z.string().trim().min(10, "Token verifikasi webhook terlalu pendek").max(200),
});

export const createQrisSchema = z.object({
  amount: z.coerce.number().int("Nominal QRIS harus bilangan bulat rupiah").min(1, "Nominal QRIS minimal Rp1").max(10_000_000, "Nominal QRIS maksimal Rp10.000.000"),
});

export const QRIS_STATUS_LABELS = { PENDING: "Menunggu pembayaran", PAID: "Dibayar", EXPIRED: "Kedaluwarsa", CANCELLED: "Dibatalkan" } as const;
