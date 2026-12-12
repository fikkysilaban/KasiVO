import { z } from "zod";
import { optionalText } from "@/lib/zod-helpers";
import { TIMEZONES } from "@/modules/settings/schemas";

const blankToUndef = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const percent = z.coerce
  .number({ error: "Harus berupa angka" })
  .min(0, "Tidak boleh negatif")
  .max(100, "Maksimal 100")
  .refine((n) => Number.isInteger(n * 100), "Maksimal 2 angka desimal")
  .transform((n) => n.toFixed(2));

export const outletSchema = z
  .object({
    id: optionalText(40),
    name: z.string().trim().min(2, "Nama outlet minimal 2 karakter").max(120),
    code: z.preprocess(
      (v) => (typeof v === "string" ? v.trim().toUpperCase() || undefined : v),
      z.string().regex(/^[A-Z0-9]{2,10}$/, "Kode 2–10 huruf/angka tanpa spasi, misalnya OUT2").optional(),
    ),
    address: optionalText(500),
    phone: z.preprocess(blankToUndef, z.string().trim().regex(/^\+?[0-9 \-]{8,20}$/, "Nomor telepon tidak valid").optional()),
    timezone: z.enum(TIMEZONES, { error: "Zona waktu tidak valid" }),
    taxMode: z.enum(["NONE", "EXCLUSIVE", "INCLUSIVE"]),
    taxName: z.preprocess(blankToUndef, z.enum(["PPN", "PB1"]).optional()),
    taxRate: percent,
    serviceChargeRate: percent,
  })
  .refine((d) => d.taxMode === "NONE" || (d.taxName && Number(d.taxRate) > 0), {
    message: "Isi jenis dan tarif pajak, atau pilih Tanpa pajak",
    path: ["taxRate"],
  });
export type OutletInput = z.infer<typeof outletSchema>;
