import { z } from "zod";
import { optionalText } from "@/lib/zod-helpers";

/** Indonesian phone numbers are stored as 08xxxxxxxxxx: "+62 812-3456-7890" and "6281234567890" both become 081234567890. */
export function normalizePhone(v: string) {
  let d = v.replace(/[^\d+]/g, "");
  if (d.startsWith("+62")) d = `0${d.slice(3)}`;
  else if (d.startsWith("62")) d = `0${d.slice(2)}`;
  return d;
}

export const phoneSchema = z.preprocess(
  (v) => (typeof v === "string" ? (v.trim() === "" ? undefined : normalizePhone(v)) : v),
  z.string().regex(/^0\d{8,13}$/, "Nomor HP tidak valid, contoh 081234567890").optional(),
);

export const customerSchema = z.object({
  id: optionalText(40),
  name: z.string().trim().min(2, "Nama minimal 2 karakter").max(120),
  phone: phoneSchema,
  email: z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), z.email("Email tidak valid").max(160).optional()),
  address: optionalText(500),
  note: optionalText(500),
});

export type CustomerInput = z.infer<typeof customerSchema>;
