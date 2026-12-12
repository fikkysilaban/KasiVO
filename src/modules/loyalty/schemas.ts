import { z } from "zod";
import { optionalText, rupiahString } from "@/lib/zod-helpers";

export const loyaltySettingsSchema = z.object({
  loyaltyEnabled: z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean()),
  loyaltyEarnPer: rupiahString("Belanja per poin").refine((v) => Number(v) >= 100, "Minimal Rp 100"),
  loyaltyPointValue: rupiahString("Nilai 1 poin").refine((v) => Number(v) >= 1, "Minimal Rp 1"),
  loyaltyMinRedeem: z.coerce.number({ error: "Harus angka" }).int("Harus bilangan bulat").min(1, "Minimal 1").max(1_000_000),
});
export type LoyaltySettingsInput = z.infer<typeof loyaltySettingsSchema>;

export const adjustPointsSchema = z.object({
  customerId: z.string().min(1),
  points: z.coerce.number({ error: "Harus angka" }).int("Harus bilangan bulat").refine((n) => n !== 0, "Tidak boleh 0").refine((n) => Math.abs(n) <= 1_000_000, "Terlalu besar"),
  note: optionalText(300).refine((v) => Boolean(v && v.length >= 3), "Tulis alasannya"),
});
export type AdjustPointsInput = z.infer<typeof adjustPointsSchema>;

export const LOYALTY_TYPE_LABELS = {
  EARN: "Dapat poin",
  REDEEM: "Tukar poin",
  VOID_REVERSAL: "Batal transaksi",
  REFUND_REVERSAL: "Refund",
  ADJUST: "Penyesuaian",
} as const;
