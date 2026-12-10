import "server-only";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { sum } from "@/lib/money";

/** "12500.00" → "12500", "12500.50" stays: friendlier for form inputs. */
const plain = (d: { toFixed(n: number): string }) => d.toFixed(2).replace(/\.00$/, "");

export const PRODUCT_PAGE_SIZE = 25;

export type ProductFilter = { q?: string; categoryId?: string; status?: "ACTIVE" | "INACTIVE" | "ARCHIVED" | "ALL"; page?: number };

export async function listCategories(tenantId: string) {
  const rows = await prisma.category.findMany({
    where: { tenantId, deletedAt: null },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, name: true, _count: { select: { products: { where: { deletedAt: null } } } } },
  });
  return rows.map((r) => ({ id: r.id, name: r.name, productCount: r._count.products }));
}

/** Product list for the active outlet: price range, stock and low-stock flag per product. */
export async function listProducts(tenantId: string, outletId: string, f: ProductFilter) {
  const page = Math.max(1, f.page ?? 1);
  const q = f.q?.trim();
  const where: Prisma.ProductWhereInput = {
    tenantId,
    deletedAt: null,
    ...(f.status && f.status !== "ALL" ? { status: f.status } : { status: { not: "ARCHIVED" } }),
    ...(f.categoryId ? { categoryId: f.categoryId } : {}),
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { variants: { some: { deletedAt: null, OR: [{ sku: { contains: q, mode: "insensitive" } }, { barcode: q }] } } },
          ],
        }
      : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.product.count({ where }),
    prisma.product.findMany({
      where,
      orderBy: [{ name: "asc" }],
      skip: (page - 1) * PRODUCT_PAGE_SIZE,
      take: PRODUCT_PAGE_SIZE,
      select: {
        id: true, name: true, unit: true, status: true, hasVariants: true, trackStock: true, imageUrl: true,
        category: { select: { name: true } },
        variants: {
          where: { deletedAt: null, isActive: true },
          orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
          select: {
            id: true, sku: true, sellingPrice: true, costPrice: true,
            stockLevels: { where: { outletId }, select: { quantity: true, reorderPoint: true } },
          },
        },
      },
    }),
  ]);
  const items = rows.map((p) => {
    const prices = p.variants.map((v) => v.sellingPrice);
    const costs = p.variants.map((v) => v.costPrice);
    const levels = p.variants.map((v) => v.stockLevels[0]);
    const stock = sum(levels.map((l) => l?.quantity ?? 0));
    return {
      id: p.id, name: p.name, unit: p.unit, status: p.status, hasVariants: p.hasVariants, trackStock: p.trackStock, imageUrl: p.imageUrl,
      categoryName: p.category?.name ?? null,
      variantCount: p.variants.length,
      sku: p.variants[0]?.sku ?? null,
      minPrice: prices.length ? prices.reduce((a, b) => (b.lessThan(a) ? b : a)).toFixed(2) : null,
      maxPrice: prices.length ? prices.reduce((a, b) => (b.greaterThan(a) ? b : a)).toFixed(2) : null,
      minCost: costs.length ? costs.reduce((a, b) => (b.lessThan(a) ? b : a)).toFixed(2) : null,
      stock: p.trackStock && prices.length ? stock.toString() : null,
      lowStock: p.trackStock && levels.some((l) => l && l.reorderPoint.greaterThan(0) && l.quantity.lessThanOrEqualTo(l.reorderPoint)),
    };
  });
  return { items, total, page, pages: Math.max(1, Math.ceil(total / PRODUCT_PAGE_SIZE)) };
}

/** Full product for the edit form. */
export async function getProduct(tenantId: string, outletId: string, id: string) {
  const p = await prisma.product.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      options: { orderBy: { sortOrder: "asc" }, include: { values: { orderBy: { sortOrder: "asc" } } } },
      variants: {
        where: { deletedAt: null },
        orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
        include: {
          optionValues: { include: { optionValue: { select: { value: true, option: { select: { sortOrder: true } } } } } },
          stockLevels: { where: { outletId }, select: { quantity: true, reorderPoint: true } },
        },
      },
    },
  });
  if (!p) return null;
  const reorderPoint = p.variants.find((v) => v.stockLevels[0])?.stockLevels[0]?.reorderPoint.toString() ?? "0";
  return {
    id: p.id, imageUrl: p.imageUrl, name: p.name, categoryId: p.categoryId ?? "", description: p.description ?? "", unit: p.unit, status: p.status,
    trackStock: p.trackStock, allowNegativeStock: p.allowNegativeStock, taxable: p.taxable, hasVariants: p.hasVariants,
    reorderPoint: Number(reorderPoint).toString(),
    options: p.options.map((o) => ({ name: o.name, values: o.values.map((v) => v.value) })),
    variants: p.variants.map((v) => ({
      id: v.id,
      values: [...v.optionValues].sort((a, b) => a.optionValue.option.sortOrder - b.optionValue.option.sortOrder).map((x) => x.optionValue.value),
      sku: v.sku, barcode: v.barcode ?? "", costPrice: plain(v.costPrice), sellingPrice: plain(v.sellingPrice), isActive: v.isActive,
      stock: v.stockLevels[0]?.quantity.toString() ?? null,
    })),
  };
}

export async function getPriceHistory(tenantId: string, productId: string) {
  return prisma.priceHistory.findMany({
    where: { tenantId, variant: { productId } },
    orderBy: { createdAt: "desc" },
    take: 30,
    select: {
      id: true, createdAt: true, oldCostPrice: true, newCostPrice: true, oldSellingPrice: true, newSellingPrice: true, changedById: true,
      variant: { select: { name: true, sku: true } },
    },
  });
}
