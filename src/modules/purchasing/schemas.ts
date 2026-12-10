import { z } from "zod";
import { optionalText, quantityString, rupiahString } from "@/lib/zod-helpers";
import { phoneSchema } from "@/modules/customers/schemas";

export const PO_STATUS_LABELS = {
  DRAFT: "Draf",
  ORDERED: "Dipesan",
  PARTIALLY_RECEIVED: "Diterima sebagian",
  RECEIVED: "Selesai",
  CANCELLED: "Dibatalkan",
} as const;

const blankToUndef = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

export const supplierSchema = z.object({
  id: optionalText(40),
  name: z.string().trim().min(2, "Nama minimal 2 karakter").max(160),
  contactName: optionalText(120),
  phone: phoneSchema,
  email: z.preprocess(blankToUndef, z.email("Email tidak valid").max(160).optional()),
  address: optionalText(500),
  npwp: z.preprocess(blankToUndef, z.string().trim().regex(/^[\d.\-]{15,25}$/, "NPWP tidak valid").optional()),
  note: optionalText(500),
});
export type SupplierInput = z.infer<typeof supplierSchema>;

const uniqueVariants = <T extends { variantId: string }>(lines: T[], ctx: z.RefinementCtx) => {
  const ids = lines.map((l) => l.variantId);
  if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", path: ["lines"], message: "Produk yang sama tidak boleh dimasukkan dua kali" });
};

export const purchaseOrderSchema = z
  .object({
    id: optionalText(40),
    supplierId: z.string().min(1, "Pilih pemasok"),
    expectedAt: z.preprocess(blankToUndef, z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal tidak valid").optional()),
    note: optionalText(500),
    submit: z.enum(["draft", "order"]).default("draft"),
    lines: z
      .array(z.object({ variantId: z.string().min(1), quantity: quantityString("Jumlah"), unitCost: rupiahString("Harga beli") }))
      .min(1, "Tambahkan minimal satu produk")
      .max(200),
  })
  .superRefine((d, ctx) => uniqueVariants(d.lines, ctx));
export type PurchaseOrderInput = z.infer<typeof purchaseOrderSchema>;

const optionalCost = z.preprocess(blankToUndef, rupiahString("Harga beli").optional());

export const receiveSchema = z
  .object({
    purchaseOrderId: z.string().min(1),
    key: z.string().regex(/^[A-Za-z0-9-]{16,64}$/, "Kunci tidak valid"),
    note: optionalText(300),
    lines: z.array(z.object({ itemId: z.string().min(1), quantity: quantityString("Jumlah diterima", { allowZero: true }), unitCost: optionalCost })).max(200),
  })
  .superRefine((d, ctx) => {
    if (!d.lines.some((l) => Number(l.quantity) > 0)) ctx.addIssue({ code: "custom", path: ["lines"], message: "Isi jumlah diterima minimal satu barang" });
  });
export type ReceiveInput = z.infer<typeof receiveSchema>;
