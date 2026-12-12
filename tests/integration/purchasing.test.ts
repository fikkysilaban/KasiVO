/** Suppliers and purchase orders: BIZ-01, INV-06 (full and partial receive, average cost). */
import { TEST_BILLING } from "./billing-fixture";
import "dotenv/config";
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import type { AppContext } from "@/lib/session";
import { SYSTEM_ROLES } from "@/lib/permissions";
import { registerBusiness } from "@/modules/tenancy/service";
import { createProduct } from "@/modules/catalog/service";
import { productSchema } from "@/modules/catalog/schemas";
import { stockIn } from "@/modules/inventory/service";
import { stockInSchema } from "@/modules/inventory/schemas";
import { purchaseOrderSchema, receiveSchema, supplierSchema } from "@/modules/purchasing/schemas";
import { changePurchaseOrderStatus, deleteSupplier, receivePurchaseOrder, savePurchaseOrder, saveSupplier } from "@/modules/purchasing/service";
import { getPurchaseOrder, listSuppliers } from "@/modules/purchasing/queries";

const tag = randomBytes(4).toString("hex");
let owner: AppContext;
let tenantId: string;
let gula: string; // tracked, cost 10.000, 10 in stock
let jasa: string; // not tracked
let supplierId: string;

beforeAll(async () => {
  const r = await registerBusiness({ businessName: "Toko PO", outletName: "Pusat", ownerName: "Pemilik", email: `po-${tag}@test.kasivo.local`, password: "rahasia-123" });
  tenantId = r.tenantId;
  const outlet = await prisma.outlet.findFirstOrThrow({ where: { tenantId } });
  owner = {
    userId: r.userId, userName: "Pemilik", email: "", membershipId: r.membershipId, tenantId, tenantName: "Toko PO", isDemo: false,
    roleKey: "owner", roleName: "Pemilik", permissions: new Set<string>(SYSTEM_ROLES.owner.permissions),
    outlets: [{ id: outlet.id, name: outlet.name, code: outlet.code, timezone: outlet.timezone }], activeOutletId: outlet.id, billing: TEST_BILLING,
  };
  const mk = async (name: string, track: boolean) => {
    const id = (await createProduct(owner, productSchema.parse({ name, unit: "kg", status: "ACTIVE", ...(track ? { trackStock: "on" } : {}), variants: [{ values: [], sellingPrice: "15000", costPrice: "10000" }] })))!;
    return (await prisma.productVariant.findFirstOrThrow({ where: { productId: id } })).id;
  };
  gula = await mk("Gula Pasir", true);
  jasa = await mk("Ongkir", false);
  await stockIn(owner, stockInSchema.parse({ lines: [{ variantId: gula, quantity: "10" }] }));
});

afterAll(async () => {
  await prisma.purchaseOrder.deleteMany({ where: { tenantId } });
  await prisma.supplier.deleteMany({ where: { tenantId } });
  await prisma.priceHistory.deleteMany({ where: { tenantId } });
  await prisma.stockMovement.deleteMany({ where: { tenantId } });
  await prisma.stockLevel.deleteMany({ where: { tenantId } });
  await prisma.product.deleteMany({ where: { tenantId } });
  await prisma.documentSequence.deleteMany({ where: { tenantId } });
  await prisma.auditLog.deleteMany({ where: { tenantId } });
  await prisma.membership.deleteMany({ where: { tenantId } });
  await prisma.role.deleteMany({ where: { tenantId } });
  await prisma.outlet.deleteMany({ where: { tenantId } });
  await prisma.tenant.delete({ where: { id: tenantId } });
  await prisma.user.deleteMany({ where: { email: { endsWith: `-${tag}@test.kasivo.local` } } });
  await prisma.$disconnect();
});

const level = async () => (await prisma.stockLevel.findFirstOrThrow({ where: { variantId: gula } })).quantity.toString();
const cost = async () => (await prisma.productVariant.findUniqueOrThrow({ where: { id: gula } })).costPrice.toFixed(2);
const receive = (poId: string, itemId: string, quantity: string, unitCost?: string, key = randomUUID()) =>
  receivePurchaseOrder(owner, receiveSchema.parse({ purchaseOrderId: poId, key, lines: [{ itemId, quantity, unitCost }] }));

describe("purchasing", () => {
  it("creates suppliers", async () => {
    supplierId = (await saveSupplier(owner, supplierSchema.parse({ name: "CV Manis Jaya", phone: "+62 812 3333 4444" }))).id;
    const list = await listSuppliers(tenantId, { q: "0812333" });
    expect(list.rows.map((s) => s.name)).toEqual(["CV Manis Jaya"]);
  });

  it("only orders tracked products and computes totals on the server", async () => {
    await expect(savePurchaseOrder(owner, purchaseOrderSchema.parse({ supplierId, lines: [{ variantId: jasa, quantity: "1", unitCost: "1000" }] }))).rejects.toThrow("tidak dilacak");
    const po = await savePurchaseOrder(owner, purchaseOrderSchema.parse({ supplierId, submit: "draft", lines: [{ variantId: gula, quantity: "2.5", unitCost: "12.000" }] }));
    expect(po.number).toMatch(/^PO\/OUT1\/\d{8}\/0001$/);
    expect(po.status).toBe("DRAFT");
    expect(po.total.toFixed(2)).toBe("30000.00");
    // Draft can be edited
    const edited = await savePurchaseOrder(owner, purchaseOrderSchema.parse({ id: po.id, supplierId, submit: "order", lines: [{ variantId: gula, quantity: "10", unitCost: "12000" }] }));
    expect(edited.status).toBe("ORDERED");
    expect(edited.total.toFixed(2)).toBe("120000.00");
    await expect(savePurchaseOrder(owner, purchaseOrderSchema.parse({ id: po.id, supplierId, lines: [{ variantId: gula, quantity: "1", unitCost: "1" }] }))).rejects.toThrow("Hanya PO draf");
  });

  it("receives partially, updates stock and weighted average cost, and is idempotent", async () => {
    const po = await prisma.purchaseOrder.findFirstOrThrow({ where: { tenantId }, include: { items: true } });
    const item = po.items[0];
    const key = randomUUID();
    await receive(po.id, item.id, "4", "13000", key);
    const again = await receive(po.id, item.id, "4", "13000", key);
    expect(again.duplicate).toBe(true);
    expect(await level()).toBe("14");
    // (10 × 10.000 + 4 × 13.000) / 14 = 10.857,14
    expect(await cost()).toBe("10857.14");
    expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id } })).status).toBe("PARTIALLY_RECEIVED");
    await expect(receive(po.id, item.id, "7")).rejects.toThrow("melebihi sisa");
    await expect(changePurchaseOrderStatus(owner, po.id, "cancel")).rejects.toThrow("PO ini tidak bisa dibatalkan");
    await expect(deleteSupplier(owner, supplierId)).rejects.toThrow("belum selesai");

    await receive(po.id, item.id, "6"); // ordered cost 12.000
    expect(await level()).toBe("20");
    const d = await getPurchaseOrder(owner, po.id);
    expect(d?.po.status).toBe("RECEIVED");
    expect(d?.receivedValue).toBe("124000.00"); // 4 × 13.000 + 6 × 12.000
    await expect(receive(po.id, item.id, "1")).rejects.toThrow("sudah ditutup");
  });

  it("cancels an untouched PO and closes a partial one", async () => {
    const a = await savePurchaseOrder(owner, purchaseOrderSchema.parse({ supplierId, submit: "order", lines: [{ variantId: gula, quantity: "5", unitCost: "12000" }] }));
    await changePurchaseOrderStatus(owner, a.id, "cancel");
    const b = await savePurchaseOrder(owner, purchaseOrderSchema.parse({ supplierId, submit: "order", lines: [{ variantId: gula, quantity: "5", unitCost: "12000" }] }));
    const item = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { purchaseOrderId: b.id } });
    await receive(b.id, item.id, "2");
    expect(await changePurchaseOrderStatus(owner, b.id, "close")).toBe("RECEIVED");
    await expect(deleteSupplier(owner, supplierId)).resolves.toBeUndefined();
  });
});
