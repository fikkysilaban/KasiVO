import { z } from "zod";
import { checkbox, optionalText, quantityString, rupiahString } from "@/lib/zod-helpers";

export const UNITS = ["pcs", "kg", "gram", "liter", "ml", "box", "pack", "lusin", "porsi", "cup"] as const;

export const categorySchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2, "Nama kategori minimal 2 karakter").max(80),
});

const code = (label: string) =>
  z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string().trim().max(60).regex(/^[A-Za-z0-9\-_.]+$/, `${label} hanya boleh huruf, angka, - _ .`).optional(),
  );

export const variantInputSchema = z.object({
  id: z.string().optional(),
  /** Option values in option order, e.g. ["M", "Merah"]. Empty for the default variant. */
  values: z.array(z.string().trim().min(1).max(40)).max(2),
  sku: code("SKU"),
  barcode: code("Barcode"),
  costPrice: rupiahString("Harga beli"),
  sellingPrice: rupiahString("Harga jual"),
  isActive: z.boolean().default(true),
});

export const optionInputSchema = z.object({
  name: z.string().trim().min(1, "Nama opsi wajib diisi").max(40),
  values: z.array(z.string().trim().min(1).max(40)).min(1, "Isi minimal satu nilai").max(30),
});

export const productSchema = z
  .object({
    name: z.string().trim().min(2, "Nama produk minimal 2 karakter").max(160),
    categoryId: optionalText(40),
    description: optionalText(2000),
    unit: z.enum(UNITS),
    status: z.enum(["ACTIVE", "INACTIVE", "ARCHIVED"]),
    trackStock: checkbox,
    allowNegativeStock: checkbox,
    taxable: checkbox,
    reorderPoint: quantityString("Batas stok minimum", { allowZero: true }).default("0"),
    hasVariants: checkbox,
    options: z.array(optionInputSchema).max(2).default([]),
    variants: z.array(variantInputSchema).min(1, "Minimal satu varian").max(60),
  })
  .superRefine((d, ctx) => {
    if (!d.hasVariants && d.variants.length !== 1) ctx.addIssue({ code: "custom", path: ["variants"], message: "Produk tanpa varian harus punya tepat satu harga" });
    if (d.hasVariants) {
      if (d.options.length === 0) ctx.addIssue({ code: "custom", path: ["options"], message: "Tambahkan minimal satu opsi varian" });
      const names = d.options.map((o) => o.name.toLowerCase());
      if (new Set(names).size !== names.length) ctx.addIssue({ code: "custom", path: ["options"], message: "Nama opsi tidak boleh sama" });
      const keys = d.variants.map((v) => v.values.join("|").toLowerCase());
      if (new Set(keys).size !== keys.length) ctx.addIssue({ code: "custom", path: ["variants"], message: "Kombinasi varian tidak boleh ganda" });
      for (const v of d.variants)
        if (v.values.length !== d.options.length || v.values.some((val, i) => !d.options[i].values.includes(val)))
          ctx.addIssue({ code: "custom", path: ["variants"], message: "Varian tidak cocok dengan opsi" });
    }
    const skus = d.variants.map((v) => v.sku?.toUpperCase()).filter(Boolean);
    if (new Set(skus).size !== skus.length) ctx.addIssue({ code: "custom", path: ["variants"], message: "SKU tidak boleh ganda" });
    const bcs = d.variants.map((v) => v.barcode).filter(Boolean);
    if (new Set(bcs).size !== bcs.length) ctx.addIssue({ code: "custom", path: ["variants"], message: "Barcode tidak boleh ganda" });
  });

export type ProductInput = z.infer<typeof productSchema>;

/** The product form posts its variant grid as JSON in a hidden field. */
export function parseProductForm(formData: FormData) {
  const raw = Object.fromEntries(formData) as Record<string, unknown>;
  const parseJson = (v: unknown) => {
    try {
      return typeof v === "string" ? JSON.parse(v) : [];
    } catch {
      return [];
    }
  };
  return productSchema.parse({ ...raw, options: parseJson(raw.options), variants: parseJson(raw.variants) });
}
