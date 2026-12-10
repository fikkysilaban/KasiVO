/**
 * Supervisor PIN (6 digits) for POS approvals such as over-limit discounts.
 * PINs are hashed like passwords. Failed attempts are logged per requesting cashier and
 * lock PIN approval for 15 minutes after 5 failures, so a 6-digit PIN cannot be guessed.
 */
import "server-only";
import { verifyPassword } from "better-auth/crypto";
import { prisma } from "@/lib/db";
import { UserError } from "@/lib/errors";
import type { AppContext } from "@/lib/session";

export const PIN_MAX_FAILS = 5;
export const PIN_LOCK_MINUTES = 15;

/** Returns the approving supervisor's membership id and name, or throws (and records the failure). */
export async function verifySupervisorPin(ctx: AppContext, pin: string, permission: string) {
  const since = new Date(Date.now() - PIN_LOCK_MINUTES * 60_000);
  const fails = await prisma.auditLog.count({ where: { tenantId: ctx.tenantId, actorId: ctx.membershipId, action: "pos.pin.failed", createdAt: { gte: since } } });
  if (fails >= PIN_MAX_FAILS) throw new UserError(`PIN salah ${PIN_MAX_FAILS} kali. Coba lagi dalam ${PIN_LOCK_MINUTES} menit.`);

  const candidates = await prisma.membership.findMany({
    where: {
      tenantId: ctx.tenantId, isActive: true, pinHash: { not: null },
      role: { permissions: { some: { permissionKey: permission } } },
      OR: [{ allOutlets: true }, { outlets: { some: { outletId: ctx.activeOutletId } } }],
    },
    select: { id: true, pinHash: true, user: { select: { name: true } } },
  });
  for (const c of candidates) {
    if (c.pinHash && (await verifyPassword({ hash: c.pinHash, password: pin }))) return { id: c.id, name: c.user.name };
  }
  await prisma.auditLog.create({
    data: { tenantId: ctx.tenantId, actorId: ctx.membershipId, actorUserId: ctx.userId, action: "pos.pin.failed", entityType: "Membership", entityId: ctx.membershipId, after: { permission } },
  });
  const left = PIN_MAX_FAILS - fails - 1;
  throw new UserError(left > 0 ? `PIN supervisor salah. Sisa ${left} percobaan.` : `PIN salah ${PIN_MAX_FAILS} kali. Coba lagi dalam ${PIN_LOCK_MINUTES} menit.`);
}
