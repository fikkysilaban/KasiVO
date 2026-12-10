import { z } from "zod";
import { optionalText, quantityString, rupiahString } from "@/lib/zod-helpers";

export const STOCK_OUT_REASONS = {
  DAMAGED: "Rusak",
  EXPIRED: "Kedaluwarsa",
  LOST: "Hilang",
  INTERNAL_USE: "Dipakai sendiri",
  RETURN_TO_SUPPLIER: "Retur ke pemasok",
  OTHER: "Lainnya",
} as const;

const optionalCost = z.preprocess((v) => (v === "" || v == null ? undefined : v), rupiahString("Harga beli").optional());

const uniqueVariants = <T extends { variantId: string }>(lines: T[], ctx: z.RefinementCtx) => {
  const ids = lines.map((l) => l.variantId);
  if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", path: ["lines"], message: "Produk yang sama tidak boleh dimasukkan dua kali" });
};

export const stockInSchema = z
  .object({
    note: optionalText(300),
    lines: z
      .array(z.object({ variantId: z.string().min(1), quantity: quantityString("Jumlah"), unitCost: optionalCost }))
      .min(1, "Tambahkan minimal satu produk")
      .max(100),
  })
  .superRefine((d, ctx) => uniqueVariants(d.lines, ctx));

export const stockOutSchema = z
  .object({
    reason: z.enum(Object.keys(STOCK_OUT_REASONS) as [keyof typeof STOCK_OUT_REASONS, ...(keyof typeof STOCK_OUT_REASONS)[]], { error: "Pilih alasan" }),
    note: optionalText(300),
    lines: z.array(z.object({ variantId: z.string().min(1), quantity: quantityString("Jumlah") })).min(1, "Tambahkan minimal satu produk").max(100),
  })
  .superRefine((d, ctx) => {
    uniqueVariants(d.lines, ctx);
    if (d.reason === "OTHER" && !d.note) ctx.addIssue({ code: "custom", path: ["note"], message: "Tulis keterangan untuk alasan Lainnya" });
  });

export const opnameSchema = z
  .object({
    note: optionalText(500),
    lines: z
      .array(z.object({ variantId: z.string().min(1), countedQuantity: quantityString("Jumlah hitung", { allowZero: true }) }))
      .min(1, "Isi hasil hitung minimal satu produk")
      .max(500),
  })
  .superRefine((d, ctx) => uniqueVariants(d.lines, ctx));

export type StockInInput = z.infer<typeof stockInSchema>;
export type StockOutInput = z.infer<typeof stockOutSchema>;
export type OpnameInput = z.infer<typeof opnameSchema>;

/** Line-based inventory forms post their rows as JSON in a hidden "lines" field. */
export function parseLinesForm<T extends z.ZodType>(schema: T, formData: FormData): z.infer<T> {
  const raw = Object.fromEntries(formData) as Record<string, unknown>;
  let lines: unknown = [];
  try {
    lines = JSON.parse(String(raw.lines ?? "[]"));
  } catch {
    lines = [];
  }
  return schema.parse({ ...raw, lines });
}
