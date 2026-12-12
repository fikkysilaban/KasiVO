import { hashPassword, verifyPassword } from "better-auth/crypto";
import { prisma } from "@/lib/db";
import { UserError } from "@/lib/errors";
import type { AppContext } from "@/lib/session";
import { createCredentialUser, TX_OPTIONS } from "@/modules/tenancy/service";
import type { z } from "zod";
import type { createMemberSchema, memberPinSchema, memberProfileSchema, ownPinSchema, resetPasswordSchema, updateMemberSchema } from "./schemas";
import { assertWithinLimit } from "@/modules/billing/service";

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

async function assertRoleAndOutlets(tx: Tx, ctx: AppContext, roleId: string, outletIds: string[]) {
  const role = await tx.role.findFirst({ where: { id: roleId, tenantId: ctx.tenantId }, include: { permissions: { select: { permissionKey: true } } } });
  if (!role) throw new UserError("Peran tidak ditemukan");
  // Only an Owner can create or promote another Owner.
  if (role.key === "owner" && ctx.roleKey !== "owner") throw new UserError("Hanya Pemilik yang dapat memberi peran Pemilik");
  // No privilege escalation: a role may only be given by someone who holds all of its permissions.
  if (ctx.roleKey !== "owner" && role.permissions.some((p) => !ctx.permissions.has(p.permissionKey)))
    throw new UserError("Anda tidak bisa memberi peran yang izinnya melebihi izin Anda sendiri");
  if (outletIds.length) {
    const n = await tx.outlet.count({ where: { tenantId: ctx.tenantId, id: { in: outletIds }, deletedAt: null } });
    if (n !== new Set(outletIds).size) throw new UserError("Outlet tidak valid");
  }
  return role;
}

async function loadMember(tx: Tx, ctx: AppContext, membershipId: string) {
  const m = await tx.membership.findFirst({
    where: { id: membershipId, tenantId: ctx.tenantId },
    include: { role: true, outlets: true },
  });
  if (!m) throw new UserError("Pengguna tidak ditemukan");
  if (m.role.key === "owner" && ctx.roleKey !== "owner") throw new UserError("Hanya Pemilik yang dapat mengubah akun Pemilik");
  return m;
}

function audit(tx: Tx, ctx: AppContext, action: string, entityId: string, before?: unknown, after?: unknown) {
  return tx.auditLog.create({
    data: {
      tenantId: ctx.tenantId,
      actorId: ctx.membershipId,
      actorUserId: ctx.userId,
      action,
      entityType: "Membership",
      entityId,
      before: before as object | undefined,
      after: after as object | undefined,
    },
  });
}

/** AUTH-04: admin creates a user with a role and outlet access. */
export async function createMember(ctx: AppContext, input: z.infer<typeof createMemberSchema>) {
  const passwordHash = await hashPassword(input.password);
  return prisma.$transaction(async (tx) => {
    await assertWithinLimit(tx, ctx.tenantId, "users");
    const role = await assertRoleAndOutlets(tx, ctx, input.roleId, input.allOutlets ? [] : input.outletIds);
    const userId = await createCredentialUser(tx, { name: input.name, email: input.email, passwordHash });
    const m = await tx.membership.create({
      data: {
        tenantId: ctx.tenantId,
        userId,
        roleId: role.id,
        allOutlets: input.allOutlets,
        jobTitle: input.jobTitle || null,
        phone: input.phone ?? null,
        outlets: input.allOutlets ? undefined : { create: input.outletIds.map((outletId) => ({ outletId })) },
      },
    });
    await audit(tx, ctx, "user.create", m.id, undefined, { email: input.email, role: role.key, allOutlets: input.allOutlets, outletIds: input.outletIds });
    return m.id;
  }, TX_OPTIONS);
}

export async function updateMember(ctx: AppContext, input: z.infer<typeof updateMemberSchema>) {
  return prisma.$transaction(async (tx) => {
    const m = await loadMember(tx, ctx, input.membershipId);
    if (m.id === ctx.membershipId) throw new UserError("Anda tidak dapat mengubah peran akun sendiri");
    const role = await assertRoleAndOutlets(tx, ctx, input.roleId, input.allOutlets ? [] : input.outletIds);
    await tx.membershipOutlet.deleteMany({ where: { membershipId: m.id } });
    await tx.membership.update({
      where: { id: m.id },
      data: {
        roleId: role.id,
        allOutlets: input.allOutlets,
        outlets: input.allOutlets ? undefined : { create: input.outletIds.map((outletId) => ({ outletId })) },
      },
    });
    await audit(tx, ctx, "user.role.update", m.id,
      { role: m.role.key, allOutlets: m.allOutlets, outletIds: m.outlets.map((o) => o.outletId) },
      { role: role.key, allOutlets: input.allOutlets, outletIds: input.outletIds });
  }, TX_OPTIONS);
}

/** Deactivate (never hard delete) and end the user's sessions. */
export async function setMemberActive(ctx: AppContext, membershipId: string, active: boolean) {
  return prisma.$transaction(async (tx) => {
    const m = await loadMember(tx, ctx, membershipId);
    if (m.id === ctx.membershipId) throw new UserError("Anda tidak dapat menonaktifkan akun sendiri");
    if (active && !m.isActive) await assertWithinLimit(tx, ctx.tenantId, "users");
    await tx.membership.update({ where: { id: m.id }, data: { isActive: active } });
    if (!active) await tx.session.deleteMany({ where: { userId: m.userId } });
    await audit(tx, ctx, active ? "user.activate" : "user.deactivate", m.id, { isActive: m.isActive }, { isActive: active });
  }, TX_OPTIONS);
}

/** AUTH-05: admin forces a new password; all the user's sessions end. */
export async function resetMemberPassword(ctx: AppContext, input: z.infer<typeof resetPasswordSchema>) {
  const passwordHash = await hashPassword(input.password);
  return prisma.$transaction(async (tx) => {
    const m = await loadMember(tx, ctx, input.membershipId);
    const updated = await tx.account.updateMany({
      where: { userId: m.userId, providerId: "credential" },
      data: { password: passwordHash },
    });
    if (updated.count === 0) throw new UserError("Akun ini tidak memakai kata sandi");
    await tx.session.deleteMany({ where: { userId: m.userId } });
    await audit(tx, ctx, "user.password.reset", m.id);
  }, TX_OPTIONS);
}

/** Employee profile: name, phone, job title. */
export async function updateMemberProfile(ctx: AppContext, input: z.infer<typeof memberProfileSchema>) {
  return prisma.$transaction(async (tx) => {
    const m = await loadMember(tx, ctx, input.membershipId);
    const user = await tx.user.findUniqueOrThrow({ where: { id: m.userId }, select: { name: true } });
    await tx.user.update({ where: { id: m.userId }, data: { name: input.name } });
    await tx.membership.update({ where: { id: m.id }, data: { phone: input.phone ?? null, jobTitle: input.jobTitle ?? null } });
    await audit(tx, ctx, "user.profile.update", m.id,
      { name: user.name, phone: m.phone, jobTitle: m.jobTitle },
      { name: input.name, phone: input.phone ?? null, jobTitle: input.jobTitle ?? null });
  }, TX_OPTIONS);
}

/** Admin sets or clears an employee's supervisor PIN. The PIN itself is never logged. */
export async function setMemberPin(ctx: AppContext, input: z.infer<typeof memberPinSchema>) {
  const pinHash = input.pin ? await hashPassword(input.pin) : null;
  return prisma.$transaction(async (tx) => {
    const m = await loadMember(tx, ctx, input.membershipId);
    await tx.membership.update({ where: { id: m.id }, data: { pinHash } });
    await audit(tx, ctx, pinHash ? "user.pin.set" : "user.pin.clear", m.id);
  }, TX_OPTIONS);
}

/** Anyone sets their own PIN after confirming their password. */
export async function setOwnPin(ctx: AppContext, input: z.infer<typeof ownPinSchema>) {
  const account = await prisma.account.findFirst({ where: { userId: ctx.userId, providerId: "credential" }, select: { password: true } });
  if (!account?.password || !(await verifyPassword({ hash: account.password, password: input.accountPassword }))) throw new UserError("Kata sandi salah");
  const pinHash = await hashPassword(input.pin);
  return prisma.$transaction(async (tx) => {
    await tx.membership.update({ where: { id: ctx.membershipId }, data: { pinHash } });
    await audit(tx, ctx, "user.pin.set", ctx.membershipId);
  }, TX_OPTIONS);
}
