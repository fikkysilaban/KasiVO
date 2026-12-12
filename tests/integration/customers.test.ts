/** Customers: CUST-01..04 and customer on sale. */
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
import { checkoutSchema } from "@/modules/sales/schemas";
import { openShift } from "@/modules/shifts/service";
import { deleteCustomer, saveCustomer } from "@/modules/customers/service";
import { customerSchema, normalizePhone } from "@/modules/customers/schemas";
import { getCustomer, listCustomers, searchCustomers } from "@/modules/customers/queries";

const tag = randomBytes(4).toString("hex");
let owner: AppContext;
let other: AppContext;
let tenantId: string;
let otherTenantId: string;
let teh: string;

async function makeOwner(name: string): Promise<AppContext> {
  const r = await registerBusiness({ businessName: name, outletName: "Pusat", ownerName: "Pemilik", email: `cust-${randomBytes(3).toString("hex")}-${tag}@test.kasivo.local`, password: "rahasia-123" });
  const outlet = await prisma.outlet.findFirstOrThrow({ where: { tenantId: r.tenantId } });
  return {
    userId: r.userId, userName: "Pemilik", email: "", membershipId: r.membershipId, tenantId: r.tenantId, tenantName: name, isDemo: false,
    roleKey: "owner", roleName: "Pemilik", permissions: new Set<string>(SYSTEM_ROLES.owner.permissions),
    outlets: [{ id: outlet.id, name: outlet.name, code: outlet.code, timezone: outlet.timezone }], activeOutletId: outlet.id, billing: TEST_BILLING,
  };
}

beforeAll(async () => {
  owner = await makeOwner("Toko Pelanggan");
  other = await makeOwner("Toko Lain");
  tenantId = owner.tenantId;
  otherTenantId = other.tenantId;
  const id = (await createProduct(owner, productSchema.parse({ name: "Teh", unit: "pcs", status: "ACTIVE", variants: [{ values: [], sellingPrice: "10000", costPrice: "0" }] })))!;
  teh = (await prisma.productVariant.findFirstOrThrow({ where: { productId: id } })).id;
  await openShift(owner, "0");
});

afterAll(async () => {
  for (const t of [tenantId, otherTenantId]) {
    await prisma.sale.deleteMany({ where: { tenantId: t } });
    await prisma.cashierShift.deleteMany({ where: { tenantId: t } });
    await prisma.stockMovement.deleteMany({ where: { tenantId: t } });
    await prisma.stockLevel.deleteMany({ where: { tenantId: t } });
    await prisma.product.deleteMany({ where: { tenantId: t } });
    await prisma.customer.deleteMany({ where: { tenantId: t } });
    await prisma.documentSequence.deleteMany({ where: { tenantId: t } });
    await prisma.auditLog.deleteMany({ where: { tenantId: t } });
    await prisma.membership.deleteMany({ where: { tenantId: t } });
    await prisma.role.deleteMany({ where: { tenantId: t } });
    await prisma.outlet.deleteMany({ where: { tenantId: t } });
    await prisma.tenant.delete({ where: { id: t } });
  }
  await prisma.user.deleteMany({ where: { email: { endsWith: `-${tag}@test.kasivo.local` } } });
  await prisma.$disconnect();
});

describe("customers", () => {
  it("normalizes phone numbers", () => {
    expect(normalizePhone("+62 812-3456-7890")).toBe("081234567890");
    expect(normalizePhone("6281234567890")).toBe("081234567890");
    expect(customerSchema.safeParse({ name: "X", phone: "12345" }).success).toBe(false);
  });

  it("keeps phone numbers unique per tenant only", async () => {
    await saveCustomer(owner, customerSchema.parse({ name: "Budi", phone: "+6281200001111" }));
    await expect(saveCustomer(owner, customerSchema.parse({ name: "Budi 2", phone: "081200001111" }))).rejects.toThrow("Nomor HP sudah dipakai");
    await expect(saveCustomer(other, customerSchema.parse({ name: "Budi lain", phone: "081200001111" }))).resolves.toBeTruthy();
    expect((await searchCustomers(tenantId, "0812000")).map((c) => c.name)).toEqual(["Budi"]);
  });

  it("links sales to a customer and computes spend", async () => {
    const budi = (await searchCustomers(tenantId, "Budi"))[0];
    await checkout(owner, checkoutSchema.parse({ idempotencyKey: randomUUID(), customerId: budi.id, items: [{ variantId: teh, quantity: "3" }], payments: [{ method: "CASH", tendered: "50000" }] }));
    const d = await getCustomer(tenantId, budi.id);
    expect(d?.stats.count).toBe(1);
    expect(d?.stats.spend).toBe("30000.00");
    const list = await listCustomers(tenantId, { q: "bud" });
    expect(list.rows[0].count).toBe(1);
  });

  it("rejects a customer from another tenant at checkout", async () => {
    const foreign = (await searchCustomers(otherTenantId, "Budi"))[0];
    await expect(checkout(owner, checkoutSchema.parse({ idempotencyKey: randomUUID(), customerId: foreign.id, items: [{ variantId: teh, quantity: "1" }], payments: [{ method: "CASH", tendered: "50000" }] })))
      .rejects.toThrow("Pelanggan tidak ditemukan");
  });

  it("soft-deletes and frees the phone number", async () => {
    const budi = (await searchCustomers(tenantId, "Budi"))[0];
    await deleteCustomer(owner, budi.id);
    expect(await searchCustomers(tenantId, "Budi")).toEqual([]);
    await expect(saveCustomer(owner, customerSchema.parse({ name: "Budi Baru", phone: "081200001111" }))).resolves.toBeTruthy();
  });
});
