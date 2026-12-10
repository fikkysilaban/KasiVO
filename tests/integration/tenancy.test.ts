/**
 * Integration tests against a real PostgreSQL database (DATABASE_URL).
 * Covers AUTH-03 (atomic registration) and SEC-03 (tenant isolation, MVP acceptance criterion).
 */
import "dotenv/config";
import { randomBytes } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { verifyPassword } from "better-auth/crypto";
import { prisma } from "@/lib/db";
import { tenantDb } from "@/lib/tenant-db";
import { registerBusiness } from "@/modules/tenancy/service";

const tag = randomBytes(4).toString("hex");
const email = (n: string) => `${n}-${tag}@test.kasivo.local`;
const created: string[] = [];

async function register(name: string) {
  const r = await registerBusiness({ businessName: `Usaha ${name}`, outletName: `Outlet ${name}`, ownerName: `Owner ${name}`, email: email(name), password: "rahasia-123" });
  created.push(r.tenantId);
  return r;
}

afterAll(async () => {
  for (const tenantId of created) {
    await prisma.auditLog.deleteMany({ where: { tenantId } });
    await prisma.membership.deleteMany({ where: { tenantId } });
    await prisma.role.deleteMany({ where: { tenantId } });
    await prisma.outlet.deleteMany({ where: { tenantId } });
    await prisma.tenant.delete({ where: { id: tenantId } });
  }
  await prisma.user.deleteMany({ where: { email: { endsWith: `-${tag}@test.kasivo.local` } } });
  await prisma.$disconnect();
});

describe("business registration", () => {
  it("creates tenant, outlet, 5 roles, owner membership and a hashed credential in one go", async () => {
    const r = await register("a");
    const roles = await prisma.role.findMany({ where: { tenantId: r.tenantId } });
    expect(roles.map((x) => x.key).sort()).toEqual(["admin", "cashier", "inventory", "manager", "owner"]);
    const m = await prisma.membership.findUniqueOrThrow({ where: { id: r.membershipId }, include: { role: true } });
    expect(m.role.key).toBe("owner");
    expect(m.allOutlets).toBe(true);
    const acc = await prisma.account.findFirstOrThrow({ where: { userId: r.userId, providerId: "credential" } });
    expect(acc.password).not.toBe("rahasia-123");
    expect(await verifyPassword({ hash: acc.password!, password: "rahasia-123" })).toBe(true);
    expect(await prisma.auditLog.count({ where: { tenantId: r.tenantId, action: "tenant.register" } })).toBe(1);
  });

  it("rolls back everything when the email is already taken", async () => {
    const before = await prisma.tenant.count();
    await expect(registerBusiness({ businessName: "Dup", outletName: "Dup", ownerName: "Dup", email: email("a"), password: "rahasia-123" })).rejects.toThrow("Email sudah terdaftar");
    expect(await prisma.tenant.count()).toBe(before);
  });
});

describe("tenant isolation", () => {
  it("never returns or changes another tenant's rows", async () => {
    const a = await register("iso-a");
    const b = await register("iso-b");
    const dbA = tenantDb(a.tenantId);

    const outlets = await dbA.outlet.findMany();
    expect(outlets.every((o) => o.tenantId === a.tenantId)).toBe(true);
    expect(await dbA.outlet.findFirst({ where: { id: b.outletId } })).toBeNull();
    expect(await dbA.outlet.findUnique({ where: { id: b.outletId } })).toBeNull();

    const upd = await dbA.outlet.updateMany({ where: { id: b.outletId }, data: { name: "diretas" } });
    expect(upd.count).toBe(0);
    expect((await prisma.outlet.findUniqueOrThrow({ where: { id: b.outletId } })).name).toBe("Outlet iso-b");

    const c = await dbA.category.create({ data: { name: `Kategori ${tag}` } as never });
    expect(c.tenantId).toBe(a.tenantId);
    await prisma.category.delete({ where: { id: c.id } });

    await expect(dbA.outlet.update({ where: { id: a.outletId }, data: { tenantId: b.tenantId } })).rejects.toThrow("Perubahan tenant tidak diizinkan");
  });
});
