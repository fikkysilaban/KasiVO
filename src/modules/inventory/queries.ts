import "server-only";
import { prisma } from "@/lib/db";
import type { MovementType, Prisma } from "@/generated/prisma/client";

export const STOCK_PAGE_SIZE = 50;

export const MOVEMENT_LABELS: Record<MovementType, string> = {
  SALE: "Penjualan",
  SALE_VOID: "Pembatalan penjualan",
  REFUND_RESTOCK: "Refund (stok kembali)",
  PURCHASE_RECEIVE: "Penerimaan pembelian",
  STOCK_IN: "Stok masuk",
  STOCK_OUT: "Stok keluar",
  ADJUSTMENT: "Stok opname",
  TRANSFER_OUT: "Transfer keluar",
  TRANSFER_IN: "Transfer masuk",
  INITIAL: "Stok awal",
};

const variantLabel = (v: { name: string | null; product: { name: string } }) => (v.name ? `${v.product.name} (${v.name})` : v.product.name);

const trackedVariant = (tenantId: string): Prisma.ProductVariantWhereInput => ({
  tenantId, deletedAt: null, isActive: true, product: { deletedAt: null, trackStock: true, status: { not: "ARCHIVED" } },
});

async function lowStockVariantIds(outletId: string) {
  const rows = await prisma.$queryRaw<{ variantId: string }[]>`
    SELECT "variantId" FROM "StockLevel" WHERE "outletId" = ${outletId} AND "reorderPoint" > 0 AND quantity <= "reorderPoint" AND quantity > 0`;
  return rows.map((r) => r.variantId);
}

export async function getStockSummary(tenantId: string, outletId: string) {
  const [variants, low, out, value] = await Promise.all([
    prisma.productVariant.count({ where: trackedVariant(tenantId) }),
    prisma.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM "StockLevel" s JOIN "ProductVariant" v ON v.id = s."variantId" JOIN "Product" p ON p.id = v."productId"
      WHERE s."outletId" = ${outletId} AND s."reorderPoint" > 0 AND s.quantity <= s."reorderPoint" AND s.quantity > 0
        AND v."isActive" AND v."deletedAt" IS NULL AND p."trackStock" AND p."deletedAt" IS NULL AND p.status <> 'ARCHIVED'`,
    prisma.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM "ProductVariant" v JOIN "Product" p ON p.id = v."productId"
      LEFT JOIN "StockLevel" s ON s."variantId" = v.id AND s."outletId" = ${outletId}
      WHERE v."tenantId" = ${tenantId} AND v."isActive" AND v."deletedAt" IS NULL AND p."trackStock" AND p."deletedAt" IS NULL
        AND p.status <> 'ARCHIVED' AND COALESCE(s.quantity, 0) <= 0`,
    prisma.$queryRaw<{ total: Prisma.Decimal | null }[]>`
      SELECT sum(s.quantity * v."costPrice") AS total FROM "StockLevel" s JOIN "ProductVariant" v ON v.id = s."variantId"
      WHERE s."outletId" = ${outletId} AND s."tenantId" = ${tenantId} AND s.quantity > 0 AND v."deletedAt" IS NULL`,
  ]);
  return { variants, low: Number(low[0].n), out: Number(out[0].n), value: (value[0].total ?? 0).toString() };
}

export async function listStock(tenantId: string, outletId: string, f: { q?: string; categoryId?: string; filter?: "low" | "out"; page?: number }) {
  const page = Math.max(1, f.page ?? 1);
  const q = f.q?.trim();
  const and: Prisma.ProductVariantWhereInput[] = [trackedVariant(tenantId)];
  if (f.categoryId) and.push({ product: { categoryId: f.categoryId } });
  if (q)
    and.push({
      OR: [
        { sku: { contains: q, mode: "insensitive" } }, { barcode: q }, { name: { contains: q, mode: "insensitive" } },
        { product: { name: { contains: q, mode: "insensitive" } } },
      ],
    });
  if (f.filter === "low") and.push({ id: { in: await lowStockVariantIds(outletId) } });
  if (f.filter === "out") and.push({ OR: [{ stockLevels: { none: { outletId } } }, { stockLevels: { some: { outletId, quantity: { lte: 0 } } } }] });
  const where: Prisma.ProductVariantWhereInput = { AND: and };
  const [total, rows] = await Promise.all([
    prisma.productVariant.count({ where }),
    prisma.productVariant.findMany({
      where,
      orderBy: [{ product: { name: "asc" } }, { createdAt: "asc" }],
      skip: (page - 1) * STOCK_PAGE_SIZE,
      take: STOCK_PAGE_SIZE,
      select: {
        id: true, name: true, sku: true, costPrice: true,
        product: { select: { id: true, name: true, unit: true, category: { select: { name: true } } } },
        stockLevels: { where: { outletId }, select: { quantity: true, reorderPoint: true, updatedAt: true } },
      },
    }),
  ]);
  return {
    total, page, pages: Math.max(1, Math.ceil(total / STOCK_PAGE_SIZE)),
    items: rows.map((v) => {
      const l = v.stockLevels[0];
      const qty = l?.quantity.toString() ?? "0";
      const rp = l?.reorderPoint.toString() ?? "0";
      return {
        variantId: v.id, productId: v.product.id, label: variantLabel(v), sku: v.sku, unit: v.product.unit,
        categoryName: v.product.category?.name ?? null, quantity: qty, reorderPoint: rp, costPrice: v.costPrice.toFixed(2),
        status: Number(qty) <= 0 ? ("out" as const) : Number(rp) > 0 && Number(qty) <= Number(rp) ? ("low" as const) : ("ok" as const),
      };
    }),
  };
}

/** Options for the inventory line pickers (all tracked, active variants with stock in this outlet). */
export async function listVariantOptions(tenantId: string, outletId: string) {
  const rows = await prisma.productVariant.findMany({
    where: trackedVariant(tenantId),
    orderBy: [{ product: { name: "asc" } }, { createdAt: "asc" }],
    take: 5000,
    select: {
      id: true, name: true, sku: true, barcode: true, costPrice: true,
      product: { select: { name: true, unit: true } },
      stockLevels: { where: { outletId }, select: { quantity: true } },
    },
  });
  return rows.map((v) => ({
    id: v.id, label: variantLabel(v), sku: v.sku, barcode: v.barcode ?? "", unit: v.product.unit,
    quantity: v.stockLevels[0]?.quantity.toString() ?? "0", costPrice: v.costPrice.toFixed(2),
  }));
}

export async function listMovements(tenantId: string, outletId: string, f: { variantId?: string; type?: MovementType; page?: number }) {
  const page = Math.max(1, f.page ?? 1);
  const where: Prisma.StockMovementWhereInput = { tenantId, outletId, ...(f.variantId ? { variantId: f.variantId } : {}), ...(f.type ? { type: f.type } : {}) };
  const [total, rows] = await Promise.all([
    prisma.stockMovement.count({ where }),
    prisma.stockMovement.findMany({
      where, orderBy: { createdAt: "desc" }, skip: (page - 1) * STOCK_PAGE_SIZE, take: STOCK_PAGE_SIZE,
      select: {
        id: true, type: true, reason: true, quantityDelta: true, quantityBefore: true, quantityAfter: true, unitCost: true, note: true, createdAt: true,
        variant: { select: { id: true, name: true, sku: true, product: { select: { name: true, unit: true } } } },
        createdBy: { select: { user: { select: { name: true } } } },
      },
    }),
  ]);
  return {
    total, page, pages: Math.max(1, Math.ceil(total / STOCK_PAGE_SIZE)),
    items: rows.map((m) => ({
      id: m.id, type: m.type, reason: m.reason, createdAt: m.createdAt, note: m.note,
      delta: m.quantityDelta.toString(), before: m.quantityBefore.toString(), after: m.quantityAfter.toString(),
      unitCost: m.unitCost?.toFixed(2) ?? null, variantId: m.variant.id, label: variantLabel(m.variant), sku: m.variant.sku, unit: m.variant.product.unit,
      by: m.createdBy?.user.name ?? "Sistem",
    })),
  };
}

export async function listAdjustments(tenantId: string, outletId: string) {
  return prisma.stockAdjustment.findMany({
    where: { tenantId, outletId },
    orderBy: { createdAt: "desc" },
    take: 30,
    select: { id: true, number: true, note: true, postedAt: true, createdAt: true, createdBy: { select: { user: { select: { name: true } } } }, _count: { select: { items: true } } },
  });
}

export async function getAdjustment(tenantId: string, id: string) {
  return prisma.stockAdjustment.findFirst({
    where: { id, tenantId },
    select: {
      id: true, number: true, note: true, postedAt: true, outletId: true,
      createdBy: { select: { user: { select: { name: true } } } },
      items: {
        orderBy: { variant: { product: { name: "asc" } } },
        select: { id: true, systemQuantity: true, countedQuantity: true, difference: true, variant: { select: { name: true, sku: true, costPrice: true, product: { select: { name: true, unit: true } } } } },
      },
    },
  });
}
