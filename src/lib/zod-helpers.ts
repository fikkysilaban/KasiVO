import { z } from "zod";

/** Empty string → undefined, then trimmed optional string with a max length. */
export const optionalText = (max: number) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), z.string().trim().max(max).optional());

/**
 * Rupiah amount typed by a user: "12500", "12.500", "Rp 12.500", "12500,50".
 * Dots are thousand separators, a comma is the decimal mark (Indonesian format).
 * Returns a normalized decimal string ("12500.00") for Prisma Decimal columns.
 */
export const rupiahString = (label = "Harga") =>
  z
    .union([z.string(), z.number()])
    .transform((v) => String(v).replace(/rp/gi, "").replace(/\s/g, ""))
    .transform((v) => (/^\d+(\.\d{3})+(,\d{1,2})?$/.test(v) || v.includes(",") ? v.replace(/\./g, "").replace(",", ".") : v))
    .refine((v) => /^\d{1,13}(\.\d{1,2})?$/.test(v), `${label} tidak valid`)
    .transform((v) => Number.parseFloat(v).toFixed(2));

/** Non-negative quantity with up to 3 decimals (weighed goods). */
export const quantityString = (label = "Jumlah", { allowZero = false } = {}) =>
  z
    .union([z.string(), z.number()])
    .transform((v) => String(v).trim().replace(",", "."))
    .refine((v) => /^\d{1,9}(\.\d{1,3})?$/.test(v), `${label} tidak valid`)
    .refine((v) => allowZero || Number(v) > 0, `${label} harus lebih dari 0`)
    .transform((v) => Number.parseFloat(v).toFixed(3));

export const checkbox = z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean());
