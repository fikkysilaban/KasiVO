/** Checkout and shifts: POS-09..11, POS-15, POS-16. */
import { TEST_BILLING } from "./billing-fixture";
import "dotenv/config";
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { money } from "@/lib/money";
import type { AppContext } from "@/lib/session";
import { SYSTEM_ROLES, type SystemRoleKey } from "@/lib/permissions";
import { createCredentialUser, registerBusiness } from "@/modules/tenancy/service";
import { createProduct } from "@/modules/catalog/service";
import { productSchema } from "@/modules/catalog/schemas";
import { stockIn } from "@/modules/inventory/service";
import { stockInSchema } from "@/modules/inventory/schemas";
import { checkout } from "@/modules/sales/service";
import { checkoutSchema, refundSchema } from "@/modules/sales/schemas";
import { refundSale, voidSale } from "@/modules/sales/after-sale";
import { closeShift, openShift } from "@/modules/shifts/service";

const tag = randomBytes(4).toString("hex");
let owner: AppContext;
let cashier: AppContext;
let tenantId: string;
let kopi: string; // tracked, 18.000
let jasa: string; // not tracked, 5.000

const ctxFor = (base: AppContext, role: SystemRoleKey, membershipId: string): AppContext => ({ ...base, roleKey: role, membershipId, permissions: new Set<string>(SYSTEM_ROLES[role].permissions) });
const sale = (ctx: AppContext, body: Record<string, unknown>) => checkout(ctx, checkoutSchema.parse({ idempotencyKey: randomUUID(), payments: [{ method: "CASH", tendered: "1000000" }], ...body }));

beforeAll(async () => {
  const r = await registerBusiness({ businessName: "Kafe Uji", outletName: "Pusat", ownerName: "Pemilik", email: `sale-${tag}@test.kasivo.local`, password: "rahasia-123" });
  tenantId = r.tenantId;
  const outlet = await prisma.outlet.findFirstOrThrow({ where: { tenantId } });
  owner = {
    userId: r.userId, userName: "Pemilik", email: "", membershipId: r.membershipId, tenantId, tenantName: "Kafe Uji", isDemo: false,
    roleKey: "owner", roleName: "Pemilik", permissions: new Set<string>(SYSTEM_ROLES.owner.permissions),
    outlets: [{ id: outlet.id, name: outlet.name, code: outlet.code, timezone: outlet.timezone }], activeOutletId: outlet.id, billing: TEST_BILLING,
  };
  const cashierRole = await prisma.role.findFirstOrThrow({ where: { tenantId, key: "cashier" } });
  const cashierUser = await prisma.$transaction((tx) => createCredentialUser(tx, { name: "Kasir", email: `kasir-${tag}@test.kasivo.local`, passwordHash: "x" }));
  const m = await prisma.membership.create({ data: { tenantId, userId: cashierUser, roleId: cashierRole.id, allOutlets: true } });
  cashier = ctxFor(owner, "cashier", m.id);

  const mk = async (name: string, price: string, track: boolean) => {
    const id = (await createProduct(owner, productSchema.parse({ name, unit: "pcs", status: "ACTIVE", taxable: "on", ...(track ? { trackStock: "on" } : {}), variants: [{ values: [], sellingPrice: price, costPrice: "0" }] })))!;
    return (await prisma.productVariant.findFirstOrThrow({ where: { productId: id } })).id;
  };
  kopi = await mk("Kopi Susu", "18000", true);
  jasa = await mk("Biaya Antar", "5000", false);
  await stockIn(owner, stockInSchema.parse({ lines: [{ variantId: kopi, quantity: "10", unitCost: "7000" }] }));
});

afterAll(async () => {
  await prisma.refund.deleteMany({ where: { tenantId } });
  await prisma.sale.deleteMany({ where: { tenantId } });
  await prisma.cashierShift.deleteMany({ where: { tenantId } });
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

const level = async () => (await prisma.stockLevel.findFirstOrThrow({ where: { variantId: kopi } })).quantity.toString();

describe("checkout", () => {
  it("requires an open shift", async () => {
    await expect(sale(cashier, { items: [{ variantId: kopi, quantity: "1" }] })).rejects.toThrow("Buka shift");
  });

  it("uses database prices, deducts stock, numbers receipts and computes change", async () => {
    await openShift(cashier, "200000.00");
    const r = await checkout(cashier, checkoutSchema.parse({
      idempotencyKey: randomUUID(),
      items: [{ variantId: kopi, quantity: "2" }, { variantId: jasa, quantity: "1" }],
      payments: [{ method: "CASH", tendered: "50.000" }],
    }));
    const s = await prisma.sale.findUniqueOrThrow({ where: { id: r.id }, include: { items: true, payments: true } });
    expect(s.number).toMatch(/^INV\/OUT1\/\d{8}\/0001$/);
    expect([s.subtotal.toFixed(0), s.total.toFixed(0), s.changeAmount.toFixed(0), s.totalCost.toFixed(0)]).toEqual(["41000", "41000", "9000", "14000"]);
    expect(s.payments.map((p) => [p.method, p.amount.toFixed(0), p.tendered?.toFixed(0)])).toEqual([["CASH", "41000", "50000"]]);
    expect(s.items[0].productName).toBe("Kopi Susu");
    expect(await level()).toBe("8");
    const mv = await prisma.stockMovement.findFirstOrThrow({ where: { referenceId: r.id } });
    expect([mv.type, mv.quantityDelta.toString()]).toEqual(["SALE", "-2"]);
  });

  it("returns the same sale for a repeated idempotency key, even concurrently", async () => {
    const body = checkoutSchema.parse({ idempotencyKey: randomUUID(), items: [{ variantId: kopi, quantity: "1" }], payments: [{ method: "QRIS", amount: "18000" }] });
    const results = await Promise.all([checkout(cashier, body), checkout(cashier, body), checkout(cashier, body)]);
    expect(new Set(results.map((x) => x.id)).size).toBe(1);
    expect(await prisma.sale.count({ where: { idempotencyKey: body.idempotencyKey } })).toBe(1);
    expect(await level()).toBe("7");
  });

  it("blocks overselling and rolls back without using a receipt number", async () => {
    await expect(sale(cashier, { items: [{ variantId: kopi, quantity: "8" }] })).rejects.toThrow("tidak cukup");
    expect(await level()).toBe("7");
    const r = await sale(cashier, { items: [{ variantId: kopi, quantity: "1" }] });
    expect(r.number).toMatch(/\/0003$/);
  });

  it("limits cashier discounts and lets the owner give more", async () => {
    await expect(sale(cashier, { items: [{ variantId: kopi, quantity: "1", discount: { type: "PERCENT", value: "50" } }] })).rejects.toThrow("batas 10%");
    const ok = await sale(cashier, { items: [{ variantId: kopi, quantity: "1", discount: { type: "PERCENT", value: "10" } }] });
    expect((await prisma.sale.findUniqueOrThrow({ where: { id: ok.id } })).total.toFixed(0)).toBe("16200");
    await openShift(owner, "0");
    const big = await sale(owner, { items: [{ variantId: kopi, quantity: "1" }], discount: { type: "FIXED", value: "9000" } });
    expect((await prisma.sale.findUniqueOrThrow({ where: { id: big.id } })).total.toFixed(0)).toBe("9000");
  });

  it("applies outlet tax on the server and rejects short payment", async () => {
    await prisma.outlet.update({ where: { id: owner.activeOutletId }, data: { taxMode: "EXCLUSIVE", taxName: "PB1", taxRate: 10 } });
    const r = await sale(cashier, { items: [{ variantId: jasa, quantity: "2" }] });
    const s = await prisma.sale.findUniqueOrThrow({ where: { id: r.id } });
    expect([s.taxAmount.toFixed(0), s.total.toFixed(0), s.taxName]).toEqual(["1000", "11000", "PB1"]);
    await expect(sale(cashier, { items: [{ variantId: jasa, quantity: "1" }], payments: [{ method: "CASH", tendered: "5000" }] })).rejects.toThrow("kurang");
    await prisma.outlet.update({ where: { id: owner.activeOutletId }, data: { taxMode: "NONE", taxName: null, taxRate: 0 } });
  });

  it("closes the shift with expected cash and difference", async () => {
    const shift = await prisma.cashierShift.findFirstOrThrow({ where: { cashierId: cashier.membershipId, status: "OPEN" } });
    // cash sales: 41.000 + 18.000 + 16.200 + 11.000 = 86.200 (the QRIS sale is excluded)
    const closed = await closeShift(cashier, { shiftId: shift.id, countedCash: "286000.00" });
    expect([closed.expectedCash?.toFixed(0), closed.difference?.toFixed(0)]).toEqual(["286200", "-200"]);
    await expect(closeShift(cashier, { shiftId: shift.id, countedCash: "0" })).rejects.toThrow("sudah ditutup");
  });
});

describe("void and refund", () => {
  it("voids a same-day sale once and returns stock", async () => {
    await openShift(cashier, "0");
    const before = await level();
    const r = await sale(cashier, { items: [{ variantId: kopi, quantity: "2" }] });
    expect(await level()).toBe(String(Number(before) - 2));
    await voidSale(owner, { saleId: r.id, reason: "Salah input pesanan" });
    expect(await level()).toBe(before);
    const s = await prisma.sale.findUniqueOrThrow({ where: { id: r.id } });
    expect(s.status).toBe("VOIDED");
    await expect(voidSale(owner, { saleId: r.id, reason: "Salah input pesanan" })).rejects.toThrow("sudah dibatalkan");
  });

  it("refunds partially then fully, prorating order discount and reconciling to the total", async () => {
    const before = await level();
    // 3 × 18.000 + 1 × 5.000 = 59.000 − 9.000 discount = 50.000
    const r = await sale(owner, { items: [{ variantId: kopi, quantity: "3" }, { variantId: jasa, quantity: "1" }], discount: { type: "FIXED", value: "9000" } });
    const items = await prisma.saleItem.findMany({ where: { saleId: r.id }, orderBy: { id: "asc" } });
    const kopiItem = items.find((i) => i.variantId === kopi)!;
    const jasaItem = items.find((i) => i.variantId === jasa)!;
    const key = randomUUID();
    const body = refundSchema.parse({ saleId: r.id, idempotencyKey: key, reason: "Kopi tumpah", method: "CASH", restock: false, items: [{ saleItemId: kopiItem.id, quantity: "1" }] });
    const first = await refundSale(owner, body);
    expect(first.amount.toFixed(2)).toBe("15254.24"); // 50.000 × 54.000/59.000 / 3
    expect((await refundSale(owner, body)).id).toBe(first.id); // idempotent
    expect(await level()).toBe(String(Number(before) - 3)); // no restock
    expect((await prisma.sale.findUniqueOrThrow({ where: { id: r.id } })).status).toBe("PARTIALLY_REFUNDED");
    await expect(refundSale(owner, refundSchema.parse({ ...body, idempotencyKey: randomUUID(), items: [{ saleItemId: kopiItem.id, quantity: "3" }] }))).rejects.toThrow("melebihi sisa");

    const last = await refundSale(owner, refundSchema.parse({
      saleId: r.id, idempotencyKey: randomUUID(), reason: "Batal semua", method: "QRIS", restock: true,
      items: [{ saleItemId: kopiItem.id, quantity: "2" }, { saleItemId: jasaItem.id, quantity: "1" }],
    }));
    expect(money(first.amount).plus(last.amount).toFixed(2)).toBe("50000.00");
    expect(last.number).toMatch(/^RFD\/OUT1\/\d{8}\/0002$/);
    expect(await level()).toBe(String(Number(before) - 1)); // 2 restocked
    expect((await prisma.sale.findUniqueOrThrow({ where: { id: r.id } })).status).toBe("REFUNDED");
    // Cash refund reduces the owner's drawer
    const shift = await prisma.cashierShift.findFirstOrThrow({ where: { cashierId: owner.membershipId, status: "OPEN" } });
    const refundRow = await prisma.refund.findUniqueOrThrow({ where: { id: first.id } });
    expect(refundRow.shiftId).toBe(shift.id);
  });
});
