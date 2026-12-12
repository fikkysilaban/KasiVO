/** Custom roles (Phase 4). System roles stay read-only; members can only grant permissions they hold themselves. */
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { UserError } from "@/lib/errors";
import type { AppContext } from "@/lib/session";
import { Prisma } from "@/generated/prisma/client";
import { TX_OPTIONS, syncPermissions } from "@/modules/tenancy/service";
import type { RoleInput } from "./schemas";

type Tx = Prisma.TransactionClient;

function audit(tx: Tx, ctx: AppContext, action: string, entityId: string, data: { before?: unknown; after?: unknown }) {
  return tx.auditLog.create({
    data: {
      tenantId: ctx.tenantId, actorId: ctx.membershipId, actorUserId: ctx.userId, action, entityType: "Role", entityId,
      before: (data.before ?? undefined) as object | undefined, after: (data.after ?? undefined) as object | undefined,
    },
  });
}

export async function saveRole(ctx: AppContext, input: RoleInput) {
  const perms: string[] = [...new Set(input.permissions)].sort();
  const notHeld = perms.filter((p) => !ctx.permissions.has(p));
  if (notHeld.length) throw new UserError("Anda tidak bisa memberi izin yang tidak Anda miliki sendiri");
  try {
    return await prisma.$transaction(async (tx) => {
      await syncPermissions(tx);
      const dup = await tx.role.findFirst({ where: { tenantId: ctx.tenantId, name: { equals: input.name, mode: "insensitive" }, id: input.id ? { not: input.id } : undefined } });
      if (dup) throw new UserError("Nama peran sudah dipakai");
      if (input.id) {
        const cur = await tx.role.findFirst({ where: { id: input.id, tenantId: ctx.tenantId }, include: { permissions: true } });
        if (!cur) throw new UserError("Peran tidak ditemukan");
        if (cur.isSystem) throw new UserError("Peran bawaan tidak bisa diubah. Buat salinannya sebagai peran baru.");
        // Removing a permission the editor does not hold would still be a change they cannot make.
        const removed = cur.permissions.map((p) => p.permissionKey).filter((k) => !perms.includes(k) && !ctx.permissions.has(k));
        if (removed.length) throw new UserError("Peran ini punya izin yang tidak Anda miliki, jadi hanya Pemilik yang bisa mengubahnya");
        await tx.rolePermission.deleteMany({ where: { roleId: cur.id } });
        await tx.rolePermission.createMany({ data: perms.map((permissionKey) => ({ roleId: cur.id, permissionKey })) });
        const r = await tx.role.update({ where: { id: cur.id }, data: { name: input.name } });
        await audit(tx, ctx, "role.update", r.id, { before: { name: cur.name, permissions: cur.permissions.map((p) => p.permissionKey).sort() }, after: { name: r.name, permissions: perms } });
        return r;
      }
      const r = await tx.role.create({
        data: { tenantId: ctx.tenantId, key: `custom-${randomBytes(4).toString("hex")}`, name: input.name, isSystem: false, permissions: { create: perms.map((permissionKey) => ({ permissionKey })) } },
      });
      await audit(tx, ctx, "role.create", r.id, { after: { name: r.name, permissions: perms } });
      return r;
    }, TX_OPTIONS);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw new UserError("Nama peran sudah dipakai");
    throw err;
  }
}

export async function deleteRole(ctx: AppContext, id: string) {
  return prisma.$transaction(async (tx) => {
    const cur = await tx.role.findFirst({ where: { id, tenantId: ctx.tenantId }, include: { _count: { select: { memberships: true } }, permissions: true } });
    if (!cur) throw new UserError("Peran tidak ditemukan");
    if (cur.isSystem) throw new UserError("Peran bawaan tidak bisa dihapus");
    if (cur._count.memberships) throw new UserError(`Peran ini masih dipakai ${cur._count.memberships} karyawan. Ganti peran mereka dulu.`);
    await tx.role.delete({ where: { id } });
    await audit(tx, ctx, "role.delete", id, { before: { name: cur.name, permissions: cur.permissions.map((p) => p.permissionKey).sort() } });
  }, TX_OPTIONS);
}
