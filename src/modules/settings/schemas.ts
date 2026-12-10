import { z } from "zod";

const optionalText = (max: number) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), z.string().trim().max(max).optional());

const percent = z.coerce
  .number({ error: "Harus berupa angka" })
  .min(0, "Tidak boleh negatif")
  .max(100, "Maksimal 100")
  .refine((n) => Number.isInteger(n * 100), "Maksimal 2 angka desimal")
  .transform((n) => n.toFixed(2));

export const TIMEZONES = ["Asia/Jakarta", "Asia/Makassar", "Asia/Jayapura"] as const;

export const storeSettingsSchema = z
  .object({
    businessName: z.string().trim().min(2, "Nama usaha minimal 2 karakter").max(120),
    legalName: optionalText(160),
    npwp: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
      z.string().trim().regex(/^[0-9.\-]{15,25}$/, "Format NPWP tidak valid").optional(),
    ),
    phone: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
      z.string().trim().regex(/^\+?[0-9 \-]{8,20}$/, "Nomor telepon tidak valid").optional(),
    ),
    outletName: z.string().trim().min(2, "Nama outlet minimal 2 karakter").max(120),
    outletAddress: optionalText(500),
    outletPhone: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
      z.string().trim().regex(/^\+?[0-9 \-]{8,20}$/, "Nomor telepon tidak valid").optional(),
    ),
    timezone: z.enum(TIMEZONES, { error: "Zona waktu tidak valid" }),
    taxMode: z.enum(["NONE", "EXCLUSIVE", "INCLUSIVE"]),
    taxName: z.enum(["PPN", "PB1"]).optional(),
    taxRate: percent,
    serviceChargeRate: percent,
    maxCashierDiscountPct: percent,
    cashRoundingUnit: z.enum(["0", "100", "500", "1000"], { error: "Pilih pembulatan" }),
    receiptHeader: optionalText(500),
    receiptFooter: optionalText(500),
  })
  .refine((d) => d.taxMode === "NONE" || (d.taxName && Number(d.taxRate) > 0), {
    message: "Isi jenis dan tarif pajak, atau pilih Tanpa pajak",
    path: ["taxRate"],
  });

export type StoreSettingsInput = z.infer<typeof storeSettingsSchema>;
