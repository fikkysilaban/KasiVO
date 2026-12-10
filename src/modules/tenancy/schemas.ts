import { z } from "zod";

export const passwordSchema = z
  .string()
  .min(8, "Kata sandi minimal 8 karakter")
  .max(128, "Kata sandi terlalu panjang");

export const registerBusinessSchema = z.object({
  businessName: z.string().trim().min(2, "Nama usaha minimal 2 karakter").max(120),
  outletName: z.string().trim().min(2, "Nama outlet minimal 2 karakter").max(120),
  ownerName: z.string().trim().min(2, "Nama minimal 2 karakter").max(120),
  email: z.email("Format email tidak valid").trim().toLowerCase().max(160),
  password: passwordSchema,
});

export type RegisterBusinessInput = z.infer<typeof registerBusinessSchema>;
