import "server-only";
import { prisma } from "@/lib/db";

const label = (v: { name: string | null; product: { name: string } }) => (v.name ? `${v.product.name} (${v.name})` : v.product.name);

/** Every active variant (stock tracked or not) for the label picker. */
export async function listLabelOptions(tenantId: string, outletId: string) {
  const rows = await prisma.productVariant.findMany({
    where: { tenantId, deletedAt: null, isActive: true, product: { deletedAt: null, status: { not: "ARCHIVED" } } },
    orderBy: [{ product: { name: "asc" } }, { createdAt: "asc" }],
    take: 5000,
    select: { id: true, name: true, sku: true, barcode: true, sellingPrice: true, product: { select: { name: true, unit: true } }, stockLevels: { where: { outletId }, select: { quantity: true } } },
  });
  return rows.map((v) => ({
    id: v.id, label: label(v), sku: v.sku, barcode: v.barcode ?? "", unit: v.product.unit,
    quantity: v.stockLevels[0]?.quantity.toString() ?? "0", costPrice: v.sellingPrice.toFixed(2),
  }));
}

/** Variants for printing, in the order requested, each repeated `copies` times (max 1000 labels). */
export async function labelsToPrint(tenantId: string, items: { id: string; copies: number }[]) {
  const rows = await prisma.productVariant.findMany({
    where: { tenantId, id: { in: items.map((i) => i.id) }, deletedAt: null },
    select: { id: true, name: true, sku: true, barcode: true, sellingPrice: true, product: { select: { name: true } } },
  });
  const byId = new Map(rows.map((r) => [r.id, r]));
  const out: { key: string; name: string; code: string; price: string }[] = [];
  for (const i of items) {
    const v = byId.get(i.id);
    if (!v) continue;
    for (let n = 0; n < i.copies && out.length < 1000; n++) out.push({ key: `${v.id}-${n}`, name: label(v), code: v.barcode || v.sku, price: v.sellingPrice.toFixed(2) });
  }
  return out;
}
