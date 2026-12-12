/** Custom roles (Phase 4): create, edit, delete, and no privilege escalation. */
import { TEST_BILLING } from "./billing-fixture";
import "dotenv/config";
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import type { AppContext } from "@/lib/session";
import { SYSTEM_ROLES } from "@/lib/permissions";
import { registerBusiness } from "@/modules/tenancy/service";
import { roleSchema } from "@/modules/roles/schemas";
import { deleteRole, saveRole } from "@/modules/roles/service";
import { listRolesWithPermissions } from "@/modules/roles/queries";
import { createMemberSchema } from "@/modules/users/schemas";
import { createMember } from "@/modules/users/service";

const tag = randomBytes(4).toString("hex");
let owner: AppContext;
let tenantId: string;

beforeAll(async () => {
  const r = await registerBusiness({ businessName: "Toko Peran", outletName: "Pusat", ownerName: "Pemilik", email: `role-${tag}@test.kasivo.local`, password: "rahasia-123" });
  tenantId = r.tenantId;
  const outlet = await prisma.outlet.findFirstOrThrow({ where: { tenantId } });
  owner = {
    userId: r.userId, userName: "Pemilik", email: "", membershipId: r.membershipId, tenantId, tenantName: "Toko Peran", isDemo: false,
    roleKey: "owner", roleName: "Pemilik", permissions: new Set<string>(SYSTEM_ROLES.owner.permissions),
    outlets: [{ id: outlet.id, name: outlet.name, code: outlet.code, timezone: outlet.timezone }], activeOutletId: outlet.id, billing: TEST_BILLING,
  };
});

afterAll(async () => {
  await prisma.auditLog.deleteMany({ where: { tenantId } });
  await prisma.membership.deleteMany({ where: { tenantId } });
  await prisma.role.deleteMany({ where: { tenantId } });
  await prisma.outlet.deleteMany({ where: { tenantId } });
  await prisma.tenant.delete({ where: { id: tenantId } });
  await prisma.user.deleteMany({ where: { email: { endsWith: `-${tag}@test.kasivo.local` } } });
  await prisma.$disconnect();
});

describe("custom roles", () => {
  it("creates, edits and deletes a custom role; system roles are read-only", async () => {
    const r = await saveRole(owner, roleSchema.parse({ name: "Kasir Senior", permissions: ["pos.sale.create", "sale.view.own", "sale.void"] }));
    expect(r.key).toMatch(/^custom-/);
    await expect(saveRole(owner, roleSchema.parse({ name: "kasir senior", permissions: ["pos.sale.create"] }))).rejects.toThrow("sudah dipakai");
    await saveRole(owner, roleSchema.parse({ id: r.id, name: "Kasir Senior", permissions: ["pos.sale.create", "sale.view.own", "sale.void", "sale.refund"] }));
    const row = (await listRolesWithPermissions(tenantId)).find((x) => x.id === r.id)!;
    expect(row.permissions).toEqual(["pos.sale.create", "sale.refund", "sale.view.own", "sale.void"]);
    const cashier = await prisma.role.findFirstOrThrow({ where: { tenantId, key: "cashier" } });
    await expect(saveRole(owner, roleSchema.parse({ id: cashier.id, name: "Kasir", permissions: ["pos.sale.create"] }))).rejects.toThrow("bawaan");
    await expect(deleteRole(owner, cashier.id)).rejects.toThrow("bawaan");

    await createMember(owner, createMemberSchema.parse({ name: "Sari", email: `sari-${tag}@test.kasivo.local`, password: "rahasia-sari-1", roleId: r.id, allOutlets: "on" }));
    await expect(deleteRole(owner, r.id)).rejects.toThrow("masih dipakai 1 karyawan");
    const tmp = await saveRole(owner, roleSchema.parse({ name: "Sementara", permissions: ["product.view"] }));
    await deleteRole(owner, tmp.id);
    expect(await prisma.auditLog.count({ where: { tenantId, action: { startsWith: "role." } } })).toBe(4);
  });

  it("blocks privilege escalation", async () => {
    const managerPerms = new Set<string>([...SYSTEM_ROLES.manager.permissions, "employee.manage"]);
    const manager: AppContext = { ...owner, roleKey: "manager", permissions: managerPerms };
    await expect(saveRole(manager, roleSchema.parse({ name: "Super", permissions: ["billing.manage"] }))).rejects.toThrow("tidak Anda miliki");
    const admin = await prisma.role.findFirstOrThrow({ where: { tenantId, key: "admin" } });
    await expect(createMember(manager, createMemberSchema.parse({ name: "Budi", email: `budi-${tag}@test.kasivo.local`, password: "rahasia-budi-1", roleId: admin.id, allOutlets: "on" })))
      .rejects.toThrow("melebihi izin Anda");
  });
});
