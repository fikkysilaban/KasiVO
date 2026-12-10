import { z } from "zod";
import { optionalText, rupiahString } from "@/lib/zod-helpers";
import { PAYMENT_METHODS } from "@/modules/sales/schemas";

export const DEFAULT_EXPENSE_CATEGORIES = ["Sewa tempat", "Listrik & air", "Gaji karyawan", "Bahan habis pakai", "Transportasi", "Pemasaran", "Perawatan & perbaikan", "Lainnya"];

export const expenseSchema = z.object({
  id: optionalText(40),
  businessDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal tidak valid"),
  categoryId: z.string().min(1, "Pilih kategori"),
  amount: rupiahString("Nominal").refine((v) => Number(v) > 0, "Nominal harus lebih dari 0"),
  method: z.enum(Object.keys(PAYMENT_METHODS) as [keyof typeof PAYMENT_METHODS, ...(keyof typeof PAYMENT_METHODS)[]]).default("CASH"),
  description: z.string().trim().min(3, "Keterangan minimal 3 karakter").max(300),
  removePhoto: z.preprocess((v) => v === "on" || v === "true", z.boolean()).optional(),
});
export type ExpenseInput = z.infer<typeof expenseSchema>;

export const expenseCategorySchema = z.object({ name: z.string().trim().min(2, "Nama minimal 2 karakter").max(80) });
