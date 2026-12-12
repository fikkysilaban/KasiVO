/** Bayar nanti (kasbon) and settlement: CUST-05, POS pay-later. */
import { TEST_BILLING } from "./billing-fixture";
import "dotenv/config";
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import type { AppContext } from "@/lib/session";
import { SYSTEM_ROLES, type SystemRoleKey } from "@/lib/permissions";
import { createCredentialUser, registerBusiness } from "@/modules/tenancy/service";
import { createProduct } from "@/modules/catalog/service";
import { productSchema } from "@/modules/catalog/schemas";
import { checkout } from "@/modules/sales/service";
import { checkoutSchema, refundSchema, salePaymentSchema } from "@/modules/sales/schemas";
import { refundSale, voidSale } from "@/modules/sales/after-sale";
import { closeShift, expectedCash, findOpenShift, openShift } from "@/modules/shifts/service";
import { saveCustomer } from "@/modules/customers/service";
import { customerSchema } from "@/modules/customers/schemas";
import { getCustomer } from "@/modules/customers/queries";
import { recordSalePayment } from "@/modules/receivables/service";
import { listReceivables } from "@/modules/receivables/queries";

const tag = randomBytes(4).toString("hex");
let owner: AppContext;
let cashier: AppContext;
let inventory: AppContext;
let tenantId: string;
let nasi: string; // 25.000
let customerId: string;

const ctxFor = (base: AppContext, role: SystemRoleKey, membershipId: string): AppContext => ({ ...base, roleKey: role, membershipId, permissions: new Set<string>(SYSTEM_ROLES[role].permissions) });
const kasbon = (ctx: AppContext, qty: string, payments: unknown[] = []) =>
  checkout(ctx, checkoutSchema.parse({ idempotencyKey: randomUUID(), customerId, payLater: true, items: [{ variantId: nasi, quantity: qty }], payments }));
const pay = (ctx: AppContext, saleId: string, method: string, amount: string, idempotencyKey = randomUUID()) =>
  recordSalePayment(ctx, salePaymentSchema.parse({ saleId, idempotencyKey, method, amount }));

beforeAll(async () => {
  const r = await registerBusiness({ businessName: "Warung Kasbon", outletName: "Pusat", ownerName: "Pemilik", email: `rcv-${tag}@test.kasivo.local`, password: "rahasia-123" });
  tenantId = r.tenantId;
  const outlet = await prisma.outlet.findFirstOrThrow({ where: { tenantId } });
  owner = {
    userId: r.userId, userName: "Pemilik", email: "", membershipId: r.membershipId, tenantId, tenantName: "Warung Kasbon", isDemo: false,
    roleKey: "owner", roleName: "Pemilik", permissions: new Set<string>(SYSTEM_ROLES.owner.permissions),
    outlets: [{ id: outlet.id, name: outlet.name, code: outlet.code, timezone: outlet.timezone }], activeOutletId: outlet.id, billing: TEST_BILLING,
  };
  const mkMember = async (role: SystemRoleKey) => {
    const roleRow = await prisma.role.findFirstOrThrow({ where: { tenantId, key: role } });
    const u = await prisma.$transaction((tx) => createCredentialUser(tx, { name: role, email: `${role}-${tag}@test.kasivo.local`, passwordHash: "x" }));
    return ctxFor(owner, role, (await prisma.membership.create({ data: { tenantId, userId: u, roleId: roleRow.id, allOutlets: true } })).id);
  };
  cashier = await mkMember("cashier");
  inventory = await mkMember("inventory");
  const id = (await createProduct(owner, productSchema.parse({ name: "Nasi Rames", unit: "porsi", status: "ACTIVE", variants: [{ values: [], sellingPrice: "25000", costPrice: "0" }] })))!;
  nasi = (await prisma.productVariant.findFirstOrThrow({ where: { productId: id } })).id;
  customerId = (await saveCustomer(owner, customerSchema.parse({ name: "Pak Joko", phone: "081311112222" })))!.id;
  await openShift(cashier, "100000");
});

afterAll(async () => {
  await prisma.refund.deleteMany({ where: { tenantId } });
  await prisma.sale.deleteMany({ where: { tenantId } });
  await prisma.cashierShift.deleteMany({ where: { tenantId } });
  await prisma.stockMovement.deleteMany({ where: { tenantId } });
  await prisma.stockLevel.deleteMany({ where: { tenantId } });
  await prisma.product.deleteMany({ where: { tenantId } });
  await prisma.customer.deleteMany({ where: { tenantId } });
  await prisma.documentSequence.deleteMany({ where: { tenantId } });
  await prisma.auditLog.deleteMany({ where: { tenantId } });
  await prisma.membership.deleteMany({ where: { tenantId } });
  await prisma.role.deleteMany({ where: { tenantId } });
  await prisma.outlet.deleteMany({ where: { tenantId } });
  await prisma.tenant.delete({ where: { id: tenantId } });
  await prisma.user.deleteMany({ where: { email: { endsWith: `-${tag}@test.kasivo.local` } } });
  await prisma.$disconnect();
});

describe("pay later", () => {
  it("needs a customer and the permission", async () => {
    expect(checkoutSchema.safeParse({ idempotencyKey: randomUUID(), payLater: true, items: [{ variantId: nasi, quantity: "1" }], payments: [] }).success).toBe(false);
    expect(checkoutSchema.safeParse({ idempotencyKey: randomUUID(), items: [{ variantId: nasi, quantity: "1" }], payments: [] }).success).toBe(false);
    await expect(kasbon({ ...cashier, permissions: new Set([...cashier.permissions].filter((p) => p !== "pos.sale.paylater")) }, "1")).rejects.toThrow("izin transaksi bayar nanti");
  });

  it("records an unpaid sale and a partly paid sale with a cash down payment", async () => {
    const a = await kasbon(cashier, "2");
    const sa = await prisma.sale.findUniqueOrThrow({ where: { id: a.id } });
    expect(sa.paymentStatus).toBe("UNPAID");
    expect(sa.amountPaid.toFixed(2)).toBe("0.00");

    const b = await kasbon(cashier, "1", [{ method: "CASH", tendered: "10000" }]);
    const sb = await prisma.sale.findUniqueOrThrow({ where: { id: b.id } });
    expect(sb.paymentStatus).toBe("PARTIAL");
    expect(sb.amountPaid.toFixed(2)).toBe("10000.00");
    expect(sb.changeAmount.toFixed(2)).toBe("0.00");

    const list = await listReceivables(owner, {});
    expect(list.total).toBe("65000.00"); // 50.000 + 15.000
    expect(list.customers[0]).toMatchObject({ name: "Pak Joko", count: 2, due: "65000.00" });
    expect((await getCustomer(tenantId, customerId))?.stats.due).toBe("65000.00");
  });

  it("blocks refunds until paid, and blocks over-payment", async () => {
    const [s] = (await listReceivables(owner, {})).rows;
    const item = await prisma.saleItem.findFirstOrThrow({ where: { saleId: s.id } });
    await expect(refundSale(owner, refundSchema.parse({ saleId: s.id, idempotencyKey: randomUUID(), method: "CASH", reason: "salah input", items: [{ saleItemId: item.id, quantity: "1" }] }))).rejects.toThrow("harus lunas");
    await expect(pay(cashier, s.id, "CASH", "50001")).rejects.toThrow("melebihi sisa");
    await expect(pay(inventory, s.id, "QRIS", "1000")).resolves.toBeTruthy(); // service trusts the action's permission check
  });

  it("settles in parts, is idempotent, and puts cash in the receiver's shift", async () => {
    const shift = (await findOpenShift(prisma, cashier))!;
    const before = await expectedCash(prisma, shift);
    const [s] = (await listReceivables(owner, {})).rows; // oldest: 50.000 − 1.000 QRIS
    expect(s.due).toBe("49000.00");
    const key = randomUUID();
    const [p1, p2] = await Promise.all([pay(cashier, s.id, "CASH", "20000", key), pay(cashier, s.id, "CASH", "20000", key)]);
    expect(p1.id).toBe(p2.id);
    expect((await prisma.sale.findUniqueOrThrow({ where: { id: s.id } })).paymentStatus).toBe("PARTIAL");
    expect((await expectedCash(prisma, shift)).minus(before).toFixed(2)).toBe("20000.00");

    // Owner has no shift: transfer works, cash does not.
    await expect(pay(owner, s.id, "CASH", "29000")).rejects.toThrow("Buka shift");
    await pay(owner, s.id, "BANK_TRANSFER", "29000");
    const done = await prisma.sale.findUniqueOrThrow({ where: { id: s.id } });
    expect(done.paymentStatus).toBe("PAID");
    expect(done.amountPaid.toFixed(2)).toBe("50000.00");
    await expect(pay(owner, s.id, "QRIS", "1")).rejects.toThrow("sudah lunas");
    expect(await prisma.auditLog.count({ where: { tenantId, action: "sale.payment", entityId: s.id } })).toBe(3);

    // Settled sales cannot be voided; paid sales can now be refunded.
    await expect(voidSale(owner, { saleId: s.id, reason: "coba batal" })).rejects.toThrow("sudah menerima pelunasan");
  });

  it("voiding an unpaid sale clears its receivable", async () => {
    const c = await kasbon(cashier, "1");
    await voidSale(owner, { saleId: c.id, reason: "pesanan batal" });
    const list = await listReceivables(owner, {});
    expect(list.rows.map((r) => r.id)).not.toContain(c.id);
    expect(list.total).toBe("15000.00");
  });

  it("closing the shift counts the down payment and the settlement", async () => {
    const shift = (await findOpenShift(prisma, cashier))!;
    const closed = await closeShift(cashier, { shiftId: shift.id, countedCash: "130000" });
    expect(closed.expectedCash?.toFixed(2)).toBe("130000.00"); // 100.000 + DP 10.000 + pelunasan 20.000
  });
});
