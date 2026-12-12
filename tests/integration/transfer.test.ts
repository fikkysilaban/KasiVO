/** Product import/export (PROD-11) and stock notifications (SYS-04). */
import { TEST_BILLING } from "./billing-fixture";
import "dotenv/config";
import { randomBytes } from "node:crypto";
import ExcelJS from "exceljs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import type { AppContext } from "@/lib/session";
import { SYSTEM_ROLES } from "@/lib/permissions";
import { registerBusiness } from "@/modules/tenancy/service";
import { exportProductsXlsx, importProducts, importTemplateXlsx } from "@/modules/catalog/transfer";
import { getNotifications } from "@/modules/notifications/queries";

const tag = randomBytes(4).toString("hex");
let owner: AppContext;
let tenantId: string;

const csv = (text: string, name = "produk.csv") => new File([text], name, { type: "text/csv" });

beforeAll(async () => {
  const r = await registerBusiness({ businessName: "Toko Impor", outletName: "Pusat", ownerName: "Pemilik", email: `imp-${tag}@test.kasivo.local`, password: "rahasia-123" });
  tenantId = r.tenantId;
  const outlet = await prisma.outlet.findFirstOrThrow({ where: { tenantId } });
  owner = {
    userId: r.userId, userName: "Pemilik", email: "", membershipId: r.membershipId, tenantId, tenantName: "Toko Impor", isDemo: false,
    roleKey: "owner", roleName: "Pemilik", permissions: new Set<string>(SYSTEM_ROLES.owner.permissions),
    outlets: [{ id: outlet.id, name: outlet.name, code: outlet.code, timezone: outlet.timezone }], activeOutletId: outlet.id, billing: TEST_BILLING,
  };
});

afterAll(async () => {
  await prisma.stockMovement.deleteMany({ where: { tenantId } });
  await prisma.stockLevel.deleteMany({ where: { tenantId } });
  await prisma.product.deleteMany({ where: { tenantId } });
  await prisma.category.deleteMany({ where: { tenantId } });
  await prisma.documentSequence.deleteMany({ where: { tenantId } }).catch(() => undefined);
  await prisma.auditLog.deleteMany({ where: { tenantId } });
  await prisma.membership.deleteMany({ where: { tenantId } });
  await prisma.role.deleteMany({ where: { tenantId } });
  await prisma.outlet.deleteMany({ where: { tenantId } });
  await prisma.tenant.delete({ where: { id: tenantId } });
  await prisma.user.deleteMany({ where: { email: { endsWith: `-${tag}@test.kasivo.local` } } });
  await prisma.$disconnect();
});

describe("product import/export", () => {
  it("rejects the whole file when any row is invalid", async () => {
    const r = await importProducts(owner, csv("Nama produk;SKU;Harga jual;Satuan\nTeh Botol;TEH-1;5000;pcs\nX;;abc;pcs\nRoti;ROTI-1;7000;karung\n"));
    expect(r.created).toBe(0);
    expect(r.errors.map((e) => e.row)).toEqual([3, 4]);
    expect(r.errors[1].message).toContain("Satuan");
    expect(await prisma.product.count({ where: { tenantId } })).toBe(0);
    await expect(importProducts(owner, csv("Nama;Harga\n"))).rejects.toThrow("kosong");
    await expect(importProducts(owner, csv("Produk,SKU\nA,B\n"))).rejects.toThrow("wajib ada");
  });

  it("creates products from the xlsx template, with categories and initial stock", async () => {
    const tpl = await importTemplateXlsx();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(tpl as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Produk", "Petunjuk"]);
    const r = await importProducts(owner, new File([new Uint8Array(tpl)], "templat.xlsx"));
    expect(r).toEqual({ created: 2, updated: 0, errors: [] });

    const gula = await prisma.productVariant.findFirstOrThrow({ where: { tenantId, sku: "GULA-1KG" }, include: { product: { include: { category: true } }, stockLevels: true } });
    expect(gula.product.category?.name).toBe("Sembako");
    expect(gula.sellingPrice.toFixed(2)).toBe("17500.00");
    expect(gula.stockLevels[0].quantity.toNumber()).toBe(24);
    expect(gula.stockLevels[0].reorderPoint.toNumber()).toBe(5);
    expect(await prisma.stockMovement.count({ where: { tenantId, variantId: gula.id, type: "INITIAL" } })).toBe(1);
    const kopi = await prisma.product.findFirstOrThrow({ where: { tenantId, name: "Kopi Susu Gula Aren" }, include: { variants: true } });
    expect(kopi.trackStock).toBe(false);
    expect(kopi.variants[0].sku).toBeTruthy();
  });

  it("updates prices by SKU and keeps price history", async () => {
    const r = await importProducts(owner, csv('Nama produk,SKU,Harga jual,Harga beli\n"Gula Pasir 1kg",gula-1kg,"18.500",15500\n'));
    expect(r).toEqual({ created: 0, updated: 1, errors: [] });
    const v = await prisma.productVariant.findFirstOrThrow({ where: { tenantId, sku: "GULA-1KG" } });
    expect(v.sellingPrice.toFixed(2)).toBe("18500.00");
    expect(v.costPrice.toFixed(2)).toBe("15500.00");
    const h = await prisma.priceHistory.findFirstOrThrow({ where: { variantId: v.id } });
    expect([h.oldSellingPrice?.toFixed(0), h.newSellingPrice?.toFixed(0)]).toEqual(["17500", "18500"]);
    expect(await prisma.auditLog.count({ where: { tenantId, action: "product.import" } })).toBe(2);
  });

  it("exports every product to xlsx", async () => {
    const buf = await exportProductsXlsx(owner);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const ws = wb.getWorksheet("Produk")!;
    const names = ws.getColumn(1).values.filter(Boolean);
    expect(names).toEqual(["Nama produk", "Gula Pasir 1kg", "Kopi Susu Gula Aren"]);
  });
});

describe("notifications", () => {
  it("flags low and empty stock and clears when restocked", async () => {
    const keys = async () => (await getNotifications(owner)).map((n) => n.key).filter((k) => k !== "2fa-off");
    expect((await getNotifications(owner)).map((n) => n.key)).toEqual(["2fa-off"]);
    expect(await keys()).toEqual([]);
    const v = await prisma.productVariant.findFirstOrThrow({ where: { tenantId, sku: "GULA-1KG" } });
    await prisma.stockLevel.updateMany({ where: { variantId: v.id }, data: { quantity: 3 } });
    const low = (await getNotifications(owner)).filter((n) => n.key !== "2fa-off");
    expect(low.map((n) => [n.key, n.title])).toEqual([["stock-low", "1 produk stok menipis"]]);
    await prisma.stockLevel.updateMany({ where: { variantId: v.id }, data: { quantity: 0 } });
    expect((await getNotifications(owner))[0]).toMatchObject({ key: "stock-out", detail: "Gula Pasir 1kg" });
    const cashier = { ...owner, roleKey: "cashier", permissions: new Set<string>(["pos.sale.create"]) };
    expect(await getNotifications(cashier)).toEqual([]);
  });
});
