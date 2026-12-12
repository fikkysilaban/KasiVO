/** Employees: profile, supervisor PIN, over-limit discount approval with lockout. */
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
import { checkoutSchema } from "@/modules/sales/schemas";
import { openShift } from "@/modules/shifts/service";
import { memberPinSchema, memberProfileSchema, pinSchema } from "@/modules/users/schemas";
import { setMemberPin, updateMemberProfile } from "@/modules/users/service";

const tag = randomBytes(4).toString("hex");
let owner: AppContext;
let cashier: AppContext;
let manager: AppContext;
let tenantId: string;
let kue: string;

const ctxFor = (base: AppContext, role: SystemRoleKey, membershipId: string): AppContext => ({ ...base, roleKey: role, membershipId, permissions: new Set<string>(SYSTEM_ROLES[role].permissions) });
const discounted = (pin?: string) => checkout(cashier, checkoutSchema.parse({
  idempotencyKey: randomUUID(), items: [{ variantId: kue, quantity: "1" }], discount: { type: "PERCENT", value: "50" },
  payments: [{ method: "CASH", tendered: "100000" }], ...(pin ? { approvalPin: pin } : {}),
}));

beforeAll(async () => {
  const r = await registerBusiness({ businessName: "Toko Kue", outletName: "Pusat", ownerName: "Pemilik", email: `emp-${tag}@test.kasivo.local`, password: "rahasia-123" });
  tenantId = r.tenantId;
  const outlet = await prisma.outlet.findFirstOrThrow({ where: { tenantId } });
  owner = {
    userId: r.userId, userName: "Pemilik", email: "", membershipId: r.membershipId, tenantId, tenantName: "Toko Kue", isDemo: false,
    roleKey: "owner", roleName: "Pemilik", permissions: new Set<string>(SYSTEM_ROLES.owner.permissions),
    outlets: [{ id: outlet.id, name: outlet.name, code: outlet.code, timezone: outlet.timezone }], activeOutletId: outlet.id, billing: TEST_BILLING,
  };
  const mk = async (role: SystemRoleKey) => {
    const roleRow = await prisma.role.findFirstOrThrow({ where: { tenantId, key: role } });
    const u = await prisma.$transaction((tx) => createCredentialUser(tx, { name: role, email: `${role}-${tag}@test.kasivo.local`, passwordHash: "x" }));
    return ctxFor(owner, role, (await prisma.membership.create({ data: { tenantId, userId: u, roleId: roleRow.id, allOutlets: true } })).id);
  };
  cashier = await mk("cashier");
  manager = await mk("manager");
  const id = (await createProduct(owner, productSchema.parse({ name: "Kue Lapis", unit: "pcs", status: "ACTIVE", variants: [{ values: [], sellingPrice: "40000", costPrice: "0" }] })))!;
  kue = (await prisma.productVariant.findFirstOrThrow({ where: { productId: id } })).id;
  await openShift(cashier, "0");
});

afterAll(async () => {
  await prisma.sale.deleteMany({ where: { tenantId } });
  await prisma.cashierShift.deleteMany({ where: { tenantId } });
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

describe("employees", () => {
  it("rejects weak PINs", () => {
    for (const p of ["111111", "123456", "987654", "12345", "abcdef"]) expect(pinSchema.safeParse(p).success).toBe(false);
    expect(pinSchema.safeParse("482915").success).toBe(true);
  });

  it("updates the profile", async () => {
    await updateMemberProfile(owner, memberProfileSchema.parse({ membershipId: cashier.membershipId, name: "Sinta", phone: "+62 811 2222 3333", jobTitle: "Kasir pagi" }));
    const m = await prisma.membership.findUniqueOrThrow({ where: { id: cashier.membershipId }, include: { user: true } });
    expect([m.user.name, m.phone, m.jobTitle]).toEqual(["Sinta", "081122223333", "Kasir pagi"]);
  });

  it("needs a supervisor PIN for a discount over the cashier limit", async () => {
    await expect(discounted()).rejects.toThrow("Minta PIN supervisor");
    // A cashier's own PIN does not count: cashiers cannot give unlimited discounts.
    await setMemberPin(owner, memberPinSchema.parse({ membershipId: cashier.membershipId, pin: "271828" }));
    await expect(discounted("271828")).rejects.toThrow("PIN supervisor salah");
    await setMemberPin(owner, memberPinSchema.parse({ membershipId: manager.membershipId, pin: "314159" }));
    const s = await discounted("314159");
    const sale = await prisma.sale.findUniqueOrThrow({ where: { id: s.id } });
    expect(sale.discountApprovedById).toBe(manager.membershipId);
    expect(sale.total.toFixed(2)).toBe("20000.00");
    const hash = (await prisma.membership.findUniqueOrThrow({ where: { id: manager.membershipId } })).pinHash;
    expect(hash).not.toContain("314159");
  });

  it("locks PIN approval after 5 failures", async () => {
    // One failure already recorded above.
    for (let i = 0; i < 4; i++) await expect(discounted("000001")).rejects.toThrow(/PIN/);
    await expect(discounted("314159")).rejects.toThrow("Coba lagi dalam 15 menit");
    expect(await prisma.auditLog.count({ where: { tenantId, action: "pos.pin.failed" } })).toBe(5);
  });
});
