/** Inventory: movements ledger, weighted average cost, stock out guard, stock count, concurrency (INV-01..06). */
import { TEST_BILLING } from "./billing-fixture";
import "dotenv/config";
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import type { AppContext } from "@/lib/session";
import { SYSTEM_ROLES } from "@/lib/permissions";
import { registerBusiness } from "@/modules/tenancy/service";
import { createProduct } from "@/modules/catalog/service";
import { productSchema } from "@/modules/catalog/schemas";
import { postStockOpname, stockIn, stockOut } from "@/modules/inventory/service";
import { opnameSchema, stockInSchema, stockOutSchema } from "@/modules/inventory/schemas";
import { getStockSummary, listStock } from "@/modules/inventory/queries";

const tag = randomBytes(4).toString("hex");
let ctx: AppContext;
let tenantId: string;

async function product(name: string, price = "10000", extra: Record<string, unknown> = {}) {
  const id = (await createProduct(ctx, productSchema.parse({ name, unit: "pcs", status: "ACTIVE", trackStock: "on", reorderPoint: "3", variants: [{ values: [], sellingPrice: price, costPrice: "0" }], ...extra })))!;
  return (await prisma.productVariant.findFirstOrThrow({ where: { productId: id } })).id;
}
const level = async (variantId: string) =>
  (await prisma.stockLevel.findUniqueOrThrow({ where: { outletId_variantId: { outletId: ctx.activeOutletId, variantId } } })).quantity.toString();

beforeAll(async () => {
  const r = await registerBusiness({ businessName: "Toko Stok", outletName: "Pusat", ownerName: "Stok", email: `stok-${tag}@test.kasivo.local`, password: "rahasia-123" });
  tenantId = r.tenantId;
  const outlet = await prisma.outlet.findFirstOrThrow({ where: { tenantId } });
  ctx = {
    userId: r.userId, userName: "Stok", email: "", membershipId: r.membershipId, tenantId, tenantName: "Toko Stok", isDemo: false,
    roleKey: "owner", roleName: "Pemilik", permissions: new Set<string>(SYSTEM_ROLES.owner.permissions),
    outlets: [{ id: outlet.id, name: outlet.name, code: outlet.code, timezone: outlet.timezone }], activeOutletId: outlet.id, billing: TEST_BILLING,
  };
});

afterAll(async () => {
  await prisma.stockMovement.deleteMany({ where: { tenantId } });
  await prisma.stockAdjustment.deleteMany({ where: { tenantId } });
  await prisma.stockLevel.deleteMany({ where: { tenantId } });
  await prisma.product.deleteMany({ where: { tenantId } });
  await prisma.documentSequence.deleteMany({ where: { tenantId } });
  await prisma.auditLog.deleteMany({ where: { tenantId } });
  await prisma.membership.deleteMany({ where: { tenantId } });
  await prisma.role.deleteMany({ where: { tenantId } });
  await prisma.outlet.deleteMany({ where: { tenantId } });
  await prisma.tenant.delete({ where: { id: tenantId } });
  await prisma.user.deleteMany({ where: { email: `stok-${tag}@test.kasivo.local` } });
  await prisma.$disconnect();
});

describe("inventory", () => {
  it("records stock in with a ledger entry and weighted average cost", async () => {
    const v = await product("Beras 5kg");
    await stockIn(ctx, stockInSchema.parse({ lines: [{ variantId: v, quantity: "10", unitCost: "60.000" }] }));
    await stockIn(ctx, stockInSchema.parse({ lines: [{ variantId: v, quantity: "10", unitCost: "70000" }] }));
    expect(await level(v)).toBe("20");
    const variant = await prisma.productVariant.findUniqueOrThrow({ where: { id: v } });
    expect(variant.costPrice.toFixed(2)).toBe("65000.00"); // (10×60.000 + 10×70.000) / 20
    const moves = await prisma.stockMovement.findMany({ where: { variantId: v }, orderBy: { createdAt: "asc" } });
    expect(moves.map((m) => [m.type, m.quantityBefore.toString(), m.quantityAfter.toString()])).toEqual([["STOCK_IN", "0", "10"], ["STOCK_IN", "10", "20"]]);
    expect(await prisma.priceHistory.count({ where: { variantId: v } })).toBe(2);
  });

  it("refuses stock out beyond available stock and rolls back the whole document", async () => {
    const a = await product("Gula 1kg");
    const b = await product("Minyak 1L");
    await stockIn(ctx, stockInSchema.parse({ lines: [{ variantId: a, quantity: "5" }, { variantId: b, quantity: "1" }] }));
    await expect(
      stockOut(ctx, stockOutSchema.parse({ reason: "DAMAGED", lines: [{ variantId: a, quantity: "2" }, { variantId: b, quantity: "3" }] })),
    ).rejects.toThrow("tidak cukup");
    expect(await level(a)).toBe("5");
    await stockOut(ctx, stockOutSchema.parse({ reason: "EXPIRED", lines: [{ variantId: a, quantity: "2" }] }));
    expect(await level(a)).toBe("3");
    const m = await prisma.stockMovement.findFirstOrThrow({ where: { variantId: a, type: "STOCK_OUT" } });
    expect(m.reason).toBe("EXPIRED");
    expect(m.quantityDelta.toString()).toBe("-2");
  });

  it("allows negative stock only when the product allows it", async () => {
    const v = await product("Es Teh", "5000", { allowNegativeStock: "on" });
    await stockOut(ctx, stockOutSchema.parse({ reason: "INTERNAL_USE", lines: [{ variantId: v, quantity: "2" }] }));
    expect(await level(v)).toBe("-2");
  });

  it("never oversells under concurrent stock out", async () => {
    const v = await product("Telur");
    await stockIn(ctx, stockInSchema.parse({ lines: [{ variantId: v, quantity: "3" }] }));
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () => stockOut(ctx, stockOutSchema.parse({ reason: "LOST", lines: [{ variantId: v, quantity: "1" }] }))),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(3);
    expect(await level(v)).toBe("0");
  });

  it("posts a stock count with numbered documents and adjustment movements", async () => {
    const v = await product("Kopi Sachet");
    await stockIn(ctx, stockInSchema.parse({ lines: [{ variantId: v, quantity: "12" }] }));
    const first = await postStockOpname(ctx, opnameSchema.parse({ lines: [{ variantId: v, countedQuantity: "10" }] }));
    const second = await postStockOpname(ctx, opnameSchema.parse({ lines: [{ variantId: v, countedQuantity: "10" }] }));
    expect(first.number).toMatch(/^ADJ\/OUT1\/\d{8}\/0001$/);
    expect(second.number).toMatch(/\/0002$/);
    expect(first.changed).toBe(1);
    expect(second.changed).toBe(0);
    expect(await level(v)).toBe("10");
    const item = await prisma.stockAdjustmentItem.findFirstOrThrow({ where: { adjustmentId: first.id } });
    expect([item.systemQuantity.toString(), item.difference.toString()]).toEqual(["12", "-2"]);
  });

  it("summarises low and out-of-stock items for the outlet", async () => {
    const s = await getStockSummary(tenantId, ctx.activeOutletId);
    expect(s.out).toBeGreaterThanOrEqual(2); // Telur 0, Es Teh -2
    const low = await listStock(tenantId, ctx.activeOutletId, { filter: "low" });
    expect(low.items.map((i) => i.label)).toEqual(["Gula 1kg", "Minyak 1L"]); // 3 and 1, both ≤ reorder point 3
    expect(s.value).not.toBe("0");
  });
});
