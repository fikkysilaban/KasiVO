/** Products module: create/update with variants, price history, tenant scoping (PROD-01..12). */
import { TEST_BILLING } from "./billing-fixture";
import "dotenv/config";
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import type { AppContext } from "@/lib/session";
import { SYSTEM_ROLES, type SystemRoleKey } from "@/lib/permissions";
import { registerBusiness } from "@/modules/tenancy/service";
import { createProduct, saveCategory, updateProduct } from "@/modules/catalog/service";
import { productSchema } from "@/modules/catalog/schemas";
import { getProduct, listProducts } from "@/modules/catalog/queries";

const tag = randomBytes(4).toString("hex");
const tenants: string[] = [];
let ctx: AppContext;
let other: AppContext;

async function makeCtx(name: string, role: SystemRoleKey = "owner"): Promise<AppContext> {
  const r = await registerBusiness({ businessName: `Toko ${name}`, outletName: "Pusat", ownerName: name, email: `${name}-${tag}@test.kasivo.local`, password: "rahasia-123" });
  tenants.push(r.tenantId);
  const outlet = await prisma.outlet.findFirstOrThrow({ where: { tenantId: r.tenantId } });
  return {
    userId: r.userId, userName: name, email: "", membershipId: r.membershipId, tenantId: r.tenantId, tenantName: name, isDemo: false,
    roleKey: role, roleName: role, permissions: new Set<string>(SYSTEM_ROLES[role].permissions),
    outlets: [{ id: outlet.id, name: outlet.name, code: outlet.code, timezone: outlet.timezone }], activeOutletId: outlet.id, billing: TEST_BILLING,
  };
}

const base = {
  name: "Kaos Polos", unit: "pcs", status: "ACTIVE", trackStock: "on", taxable: "on", reorderPoint: "5",
};

beforeAll(async () => {
  ctx = await makeCtx("cat-a");
  other = await makeCtx("cat-b");
});

afterAll(async () => {
  for (const tenantId of tenants) {
    await prisma.stockLevel.deleteMany({ where: { tenantId } });
    await prisma.product.deleteMany({ where: { tenantId } }); // cascades variants, options, price history
    await prisma.category.deleteMany({ where: { tenantId } });
    await prisma.auditLog.deleteMany({ where: { tenantId } });
    await prisma.membership.deleteMany({ where: { tenantId } });
    await prisma.role.deleteMany({ where: { tenantId } });
    await prisma.outlet.deleteMany({ where: { tenantId } });
    await prisma.tenant.delete({ where: { id: tenantId } });
  }
  await prisma.user.deleteMany({ where: { email: { endsWith: `-${tag}@test.kasivo.local` } } });
  await prisma.$disconnect();
});

describe("products", () => {
  it("creates a simple product with auto SKU, stock row and audit", async () => {
    const id = (await createProduct(ctx, productSchema.parse({ ...base, name: "Kopi Susu", variants: [{ values: [], sellingPrice: "18.000", costPrice: "7500" }] })))!;
    const v = await prisma.productVariant.findFirstOrThrow({ where: { productId: id } });
    expect(v.sku).toMatch(/^KOP-[0-9A-F]{5}$/);
    expect(v.sellingPrice.toFixed(2)).toBe("18000.00");
    expect(v.isDefault).toBe(true);
    const level = await prisma.stockLevel.findUniqueOrThrow({ where: { outletId_variantId: { outletId: ctx.activeOutletId, variantId: v.id } } });
    expect(level.quantity.toString()).toBe("0");
    expect(level.reorderPoint.toString()).toBe("5");
    expect(await prisma.auditLog.count({ where: { tenantId: ctx.tenantId, action: "product.create", entityId: id } })).toBe(1);
  });

  it("creates a variant grid, then updates prices with history and deactivates removed combinations", async () => {
    const options = [{ name: "Ukuran", values: ["S", "M"] }, { name: "Warna", values: ["Hitam"] }];
    const id = (await createProduct(ctx, productSchema.parse({
      ...base, hasVariants: "true", options,
      variants: [
        { values: ["S", "Hitam"], sku: "kaos-s", sellingPrice: "50000", costPrice: "30000" },
        { values: ["M", "Hitam"], sku: "KAOS-M", barcode: "899000111", sellingPrice: "55000", costPrice: "32000" },
      ],
    })))!;
    const p = (await getProduct(ctx.tenantId, ctx.activeOutletId, id))!;
    expect(p.variants.map((v) => `${v.sku}:${v.values.join("/")}`)).toEqual(["KAOS-S:S/Hitam", "KAOS-M:M/Hitam"]);

    const s = p.variants[0];
    await updateProduct(ctx, id, productSchema.parse({
      ...base, hasVariants: "true",
      options: [{ name: "Ukuran", values: ["S", "M", "L"] }, { name: "Warna", values: ["Hitam"] }],
      variants: [
        { id: s.id, values: ["S", "Hitam"], sku: s.sku, sellingPrice: "52000", costPrice: "30000" },
        { values: ["L", "Hitam"], sellingPrice: "60000", costPrice: "35000" },
      ],
    }));
    const after = await prisma.productVariant.findMany({ where: { productId: id }, orderBy: { createdAt: "asc" } });
    expect(after).toHaveLength(3);
    expect(after.find((v) => v.sku === "KAOS-M")!.isActive).toBe(false);
    expect(after.find((v) => v.name === "L / Hitam")!.isActive).toBe(true);
    const hist = await prisma.priceHistory.findMany({ where: { variantId: s.id } });
    expect(hist).toHaveLength(1);
    expect(hist[0].oldSellingPrice!.toFixed(0)).toBe("50000");
    expect(hist[0].newSellingPrice!.toFixed(0)).toBe("52000");
    expect(await prisma.auditLog.count({ where: { tenantId: ctx.tenantId, action: "product.price.update", entityId: id } })).toBe(1);
  });

  it("rejects a duplicate SKU or barcode within a tenant but allows it in another tenant", async () => {
    const dup = productSchema.parse({ ...base, name: "Lain", variants: [{ values: [], sku: "KAOS-S", sellingPrice: "1000", costPrice: "0" }] });
    await expect(createProduct(ctx, dup)).rejects.toThrow("SKU sudah dipakai");
    const bc = productSchema.parse({ ...base, name: "Lain", variants: [{ values: [], barcode: "899000111", sellingPrice: "1000", costPrice: "0" }] });
    await expect(createProduct(ctx, bc)).rejects.toThrow("Barcode sudah dipakai");
    await expect(createProduct(other, dup)).resolves.toBeTruthy();
  });

  it("keeps cost price unchanged for users without product.cost.view", async () => {
    const id = (await createProduct(ctx, productSchema.parse({ ...base, name: "Teh", variants: [{ values: [], sellingPrice: "5000", costPrice: "2000" }] })))!;
    const v = await prisma.productVariant.findFirstOrThrow({ where: { productId: id } });
    const noCost = { ...ctx, permissions: new Set([...ctx.permissions].filter((k) => k !== "product.cost.view")) };
    await updateProduct(noCost, id, productSchema.parse({ ...base, name: "Teh", variants: [{ id: v.id, values: [], sku: v.sku, sellingPrice: "6000", costPrice: "0" }] }));
    const after = await prisma.productVariant.findUniqueOrThrow({ where: { id: v.id } });
    expect(after.costPrice.toFixed(0)).toBe("2000");
    expect(after.sellingPrice.toFixed(0)).toBe("6000");
  });

  it("rejects duplicate category names and never lists another tenant's products", async () => {
    await saveCategory(ctx, { name: "Minuman" });
    await expect(saveCategory(ctx, { name: "minuman" })).rejects.toThrow("sudah dipakai");
    const mine = await listProducts(ctx.tenantId, ctx.activeOutletId, { q: "kaos" });
    expect(mine.items.map((p) => p.name)).toEqual(["Kaos Polos"]);
    const theirs = await listProducts(other.tenantId, other.activeOutletId, {});
    expect(theirs.items.every((p) => p.name === "Lain")).toBe(true);
    // Other tenant cannot edit my product.
    const first = mine.items[0];
    await expect(updateProduct(other, first.id, productSchema.parse({ ...base, variants: [{ values: [], sellingPrice: "1", costPrice: "0" }] }))).rejects.toThrow("Produk tidak ditemukan");
  });
});
