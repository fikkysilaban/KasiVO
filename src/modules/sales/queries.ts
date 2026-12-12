import "server-only";
import { prisma } from "@/lib/db";

/** Everything the POS screen needs for one outlet, loaded once per visit. */
export async function getPosCatalog(tenantId: string, outletId: string) {
  const [outlet, settings, categories, products, gateway] = await Promise.all([
    prisma.outlet.findFirstOrThrow({ where: { id: outletId, tenantId }, select: { name: true, taxMode: true, taxName: true, taxRate: true, serviceChargeRate: true } }),
    prisma.tenantSetting.findUnique({ where: { tenantId }, select: { cashRoundingUnit: true, maxCashierDiscountPct: true, loyaltyEnabled: true, loyaltyEarnPer: true, loyaltyPointValue: true, loyaltyMinRedeem: true } }),
    prisma.category.findMany({ where: { tenantId, deletedAt: null }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    prisma.product.findMany({
      where: { tenantId, deletedAt: null, status: "ACTIVE", variants: { some: { isActive: true, deletedAt: null } } },
      orderBy: { name: "asc" },
      take: 5000,
      select: {
        id: true, name: true, categoryId: true, unit: true, taxable: true, trackStock: true, allowNegativeStock: true, imageUrl: true,
        variants: {
          where: { isActive: true, deletedAt: null },
          orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
          select: { id: true, name: true, sku: true, barcode: true, sellingPrice: true, stockLevels: { where: { outletId }, select: { quantity: true } } },
        },
      },
    }),
    prisma.paymentGateway.findUnique({ where: { tenantId }, select: { isActive: true, isLive: true } }),
  ]);
  return {
    settings: {
      outletName: outlet.name,
      taxMode: outlet.taxMode, taxName: outlet.taxName, taxRate: outlet.taxRate.toString(), serviceChargeRate: outlet.serviceChargeRate.toString(),
      cashRoundingUnit: (settings?.cashRoundingUnit ?? 0).toString(), maxDiscountPct: (settings?.maxCashierDiscountPct ?? 10).toString(),
      loyalty: settings?.loyaltyEnabled
        ? { pointValue: settings.loyaltyPointValue.toString(), earnPer: settings.loyaltyEarnPer.toString(), minRedeem: settings.loyaltyMinRedeem }
        : null,
      /** Dynamic QRIS through the store's own gateway; null = manual QRIS only. */
      qrisDynamic: gateway?.isActive ? { live: gateway.isLive } : null,
    },
    categories,
    products: products.map((p) => ({
      id: p.id, name: p.name, categoryId: p.categoryId, unit: p.unit, taxable: p.taxable, trackStock: p.trackStock,
      allowNegativeStock: p.allowNegativeStock, imageUrl: p.imageUrl,
      variants: p.variants.map((v) => ({
        id: v.id, name: v.name, sku: v.sku, barcode: v.barcode ?? "", price: v.sellingPrice.toFixed(2),
        stock: v.stockLevels[0]?.quantity.toString() ?? "0",
      })),
    })),
  };
}

export type PosCatalog = Awaited<ReturnType<typeof getPosCatalog>>;
