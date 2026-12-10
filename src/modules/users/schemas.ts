import { z } from "zod";
import { passwordSchema } from "@/modules/tenancy/schemas";
import { phoneSchema } from "@/modules/customers/schemas";

/** 6 digits, not all the same and not a simple run like 123456. */
export const pinSchema = z
  .string()
  .regex(/^\d{6}$/, "PIN harus 6 angka")
  .refine((p) => !/^(\d)\1{5}$/.test(p) && !"0123456789".includes(p) && !"9876543210".includes(p), "PIN terlalu mudah ditebak");

const outletIds = z.preprocess(
  (v) => (Array.isArray(v) ? v : typeof v === "string" && v ? [v] : []),
  z.array(z.string().min(1)).max(100),
);

export const createMemberSchema = z
  .object({
    name: z.string().trim().min(2, "Nama minimal 2 karakter").max(120),
    email: z.email("Format email tidak valid").trim().toLowerCase().max(160),
    password: passwordSchema,
    roleId: z.string().min(1, "Pilih peran"),
    allOutlets: z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean()),
    outletIds,
    jobTitle: z.string().trim().max(80).optional(),
    phone: phoneSchema,
  })
  .refine((d) => d.allOutlets || d.outletIds.length > 0, { message: "Pilih minimal satu outlet", path: ["outletIds"] });

export const updateMemberSchema = z
  .object({
    membershipId: z.string().min(1),
    roleId: z.string().min(1, "Pilih peran"),
    allOutlets: z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean()),
    outletIds,
  })
  .refine((d) => d.allOutlets || d.outletIds.length > 0, { message: "Pilih minimal satu outlet", path: ["outletIds"] });

export const memberProfileSchema = z.object({
  membershipId: z.string().min(1),
  name: z.string().trim().min(2, "Nama minimal 2 karakter").max(120),
  phone: phoneSchema,
  jobTitle: z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), z.string().trim().max(80).optional()),
});

export const memberPinSchema = z.object({ membershipId: z.string().min(1), pin: z.union([pinSchema, z.literal("")]) });
export const ownPinSchema = z.object({ accountPassword: z.string().min(1, "Masukkan kata sandi"), pin: pinSchema, confirmPin: z.string() })
  .refine((d) => d.pin === d.confirmPin, { message: "Konfirmasi PIN tidak sama", path: ["confirmPin"] });

export const resetPasswordSchema = z.object({ membershipId: z.string().min(1), password: passwordSchema });

/** Reads repeated form fields (checkbox groups) into arrays. */
export function formToObject(formData: FormData) {
  const out: Record<string, unknown> = {};
  for (const key of new Set(formData.keys())) {
    const all = formData.getAll(key);
    out[key] = key === "outletIds" ? all : all[0];
  }
  return out;
}
