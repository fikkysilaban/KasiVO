/** Loyalty points (Phase 4): earn, redeem as discount, reverse on void and refund, manual adjustment. */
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
import { checkout } from "@/modules/sales/service";
import { checkoutSchema, refundSchema } from "@/modules/sales/schemas";
import { refundSale, voidSale } from "@/modules/sales/after-sale";
import { openShift } from "@/modules/shifts/service";
import { saveCustomer } from "@/modules/customers/service";
import { customerSchema } from "@/modules/customers/schemas";
import { adjustPointsSchema, loyaltySettingsSchema } from "@/modules/loyalty/schemas";
import { adjustPoints, saveLoyaltySettings } from "@/modules/loyalty/service";
import { calculateSale } from "@/modules/sales/calc";

const tag = randomBytes(4).toString("hex");
let owner: AppContext;
let tenantId: string;
let kopi: string; // 25.000
let customerId: string;

const balance = async () => (await prisma.customer.findUniqueOrThrow({ where: { id: customerId } })).points;
const sell = (qty: string, extra: Record<string, unknown> = {}) =>
  checkout(owner, checkoutSchema.parse({ idempotencyKey: randomUUID(), customerId, items: [{ variantId: kopi, quantity: qty }], payments: [{ method: "CASH" }], ...extra }));

beforeAll(async () => {
  const r = await registerBusiness({ businessName: "Kopi Poin", outletName: "Pusat", ownerName: "Pemilik", email: `loy-${tag}@test.kasivo.local`, password: "rahasia-123" });
  tenantId = r.tenantId;
  const outlet = await prisma.outlet.findFirstOrThrow({ where: { tenantId } });
  owner = {
    userId: r.userId, userName: "Pemilik", email: "", membershipId: r.membershipId, tenantId, tenantName: "Kopi Poin", isDemo: false,
    roleKey: "owner", roleName: "Pemilik", permissions: new Set<string>(SYSTEM_ROLES.owner.permissions),
    outlets: [{ id: outlet.id, name: outlet.name, code: outlet.code, timezone: outlet.timezone }], activeOutletId: outlet.id, billing: TEST_BILLING,
  };
  const id = (await createProduct(owner, productSchema.parse({ name: "Kopi Susu", unit: "cup", status: "ACTIVE", variants: [{ values: [], sellingPrice: "25000", costPrice: "8000" }] })))!;
  kopi = (await prisma.productVariant.findFirstOrThrow({ where: { productId: id } })).id;
  customerId = (await saveCustomer(owner, customerSchema.parse({ name: "Bu Rina", phone: "081377778888" })))!.id;
  await openShift(owner, "0");
});

afterAll(async () => {
  await prisma.refund.deleteMany({ where: { tenantId } });
  await prisma.sale.deleteMany({ where: { tenantId } });
  await prisma.cashierShift.deleteMany({ where: { tenantId } });
  await prisma.product.deleteMany({ where: { tenantId } });
  await prisma.customer.deleteMany({ where: { tenantId } });
  await prisma.tenantSetting.deleteMany({ where: { tenantId } });
  await prisma.documentSequence.deleteMany({ where: { tenantId } });
  await prisma.auditLog.deleteMany({ where: { tenantId } });
  await prisma.membership.deleteMany({ where: { tenantId } });
  await prisma.role.deleteMany({ where: { tenantId } });
  await prisma.outlet.deleteMany({ where: { tenantId } });
  await prisma.tenant.delete({ where: { id: tenantId } });
  await prisma.user.deleteMany({ where: { email: { endsWith: `-${tag}@test.kasivo.local` } } });
  await prisma.$disconnect();
});

describe("calc", () => {
  it("applies points after the order discount and outside the cashier limit", () => {
    const c = calculateSale([{ quantity: 2, unitPrice: 25000, taxable: true }], { type: "PERCENT", value: 10 }, { taxMode: "EXCLUSIVE", taxRate: 10, serviceChargeRate: 0, cashRoundingUnit: 0 }, { pointsDiscount: 5000 });
    expect([c.orderDiscountAmount.toFixed(0), c.pointsDiscount.toFixed(0), c.taxAmount.toFixed(0), c.total.toFixed(0), c.discountPercent.toFixed(0)]).toEqual(["5000", "5000", "4000", "44000", "10"]);
  });
});

describe("loyalty points", () => {
  it("earns nothing while the program is off", async () => {
    const s = await sell("1");
    expect(s.pointsEarned).toBe(0);
    await expect(sell("1", { redeemPoints: 10 })).rejects.toThrow("belum aktif");
  });

  it("earns on the amount paid and redeems as a discount", async () => {
    await saveLoyaltySettings(owner, loyaltySettingsSchema.parse({ loyaltyEnabled: "on", loyaltyEarnPer: "10.000", loyaltyPointValue: "100", loyaltyMinRedeem: "10" }));
    const s1 = await sell("4"); // 100.000 → 10 points
    expect(s1.pointsEarned).toBe(10);
    expect(await balance()).toBe(10);
    await expect(sell("1", { redeemPoints: 5 })).rejects.toThrow("Minimal tukar 10 poin");
    await expect(sell("1", { redeemPoints: 11 })).rejects.toThrow("tidak cukup");
    const s2 = await sell("1", { redeemPoints: 10 }); // 25.000 − 1.000 = 24.000 → 2 points
    expect([s2.total.toFixed(0), s2.pointsRedeemed, s2.pointsEarned]).toEqual(["24000", 10, 2]);
    expect(await balance()).toBe(2);
    const sale = await prisma.sale.findUniqueOrThrow({ where: { id: s2.id } });
    expect([sale.discountAmount.toFixed(0), sale.pointsDiscount.toFixed(0)]).toEqual(["1000", "1000"]);
  });

  it("gives back redeemed points and takes earned points on void", async () => {
    await adjustPoints(owner, adjustPointsSchema.parse({ customerId, points: "48", note: "Bonus pembukaan" })); // 50
    const s = await sell("2", { redeemPoints: 20 }); // 50.000 − 2.000 = 48.000 → 4 points; balance 50 − 20 + 4 = 34
    expect(await balance()).toBe(34);
    await voidSale(owner, { saleId: s.id, reason: "Salah input" });
    expect(await balance()).toBe(50);
  });

  it("takes back points for refunded money, never below zero", async () => {
    const s = await sell("4"); // 100.000 → 10 points, balance 60
    expect(await balance()).toBe(60);
    const item = await prisma.saleItem.findFirstOrThrow({ where: { saleId: s.id } });
    await refundSale(owner, refundSchema.parse({ saleId: s.id, idempotencyKey: randomUUID(), reason: "Kopi tumpah", method: "CASH", items: [{ saleItemId: item.id, quantity: "2" }] }));
    expect(await balance()).toBe(55); // 50.000 refunded → 5 points back
    await adjustPoints(owner, adjustPointsSchema.parse({ customerId, points: "-55", note: "Tukar hadiah" }));
    await refundSale(owner, refundSchema.parse({ saleId: s.id, idempotencyKey: randomUUID(), reason: "Kopi tumpah", method: "CASH", items: [{ saleItemId: item.id, quantity: "2" }] }));
    expect(await balance()).toBe(0);
    await expect(adjustPoints(owner, adjustPointsSchema.parse({ customerId, points: "-1", note: "Coba" }))).rejects.toThrow("tidak cukup");
    const ledger = await prisma.loyaltyEntry.findMany({ where: { customerId }, orderBy: { createdAt: "asc" } });
    expect(ledger.map((e) => e.type).filter((t) => t === "REFUND_REVERSAL")).toHaveLength(1); // nothing left to take on the second refund
    expect(ledger.at(-1)).toMatchObject({ type: "ADJUST", balanceAfter: 0 });
  });
});
