import { prisma } from "@/lib/db";
import { UserError } from "@/lib/errors";
import type { AppContext } from "@/lib/session";
import { Prisma } from "@/generated/prisma/client";
import { TX_OPTIONS } from "@/modules/tenancy/service";
import type { CustomerInput } from "./schemas";

function duplicatePhone(err: unknown): never {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw new UserError("Nomor HP sudah dipakai pelanggan lain");
  throw err;
}

/** BIZ-02: create or update a customer. Phone is unique per business. */
export async function saveCustomer(ctx: AppContext, input: CustomerInput) {
  const data = { name: input.name, phone: input.phone ?? null, email: input.email ?? null, address: input.address ?? null, note: input.note ?? null };
  try {
    return await prisma.$transaction(async (tx) => {
      if (input.id) {
        const cur = await tx.customer.findFirst({ where: { id: input.id, tenantId: ctx.tenantId, deletedAt: null } });
        if (!cur) throw new UserError("Pelanggan tidak ditemukan");
        const c = await tx.customer.update({ where: { id: cur.id }, data, select: { id: true, name: true, phone: true, points: true } });
        await tx.auditLog.create({
          data: { tenantId: ctx.tenantId, actorId: ctx.membershipId, actorUserId: ctx.userId, action: "customer.update", entityType: "Customer", entityId: c.id, before: { name: cur.name, phone: cur.phone }, after: { name: c.name, phone: c.phone } },
        });
        return c;
      }
      const c = await tx.customer.create({ data: { tenantId: ctx.tenantId, ...data }, select: { id: true, name: true, phone: true, points: true } });
      await tx.auditLog.create({
        data: { tenantId: ctx.tenantId, actorId: ctx.membershipId, actorUserId: ctx.userId, action: "customer.create", entityType: "Customer", entityId: c.id, after: { name: c.name, phone: c.phone } },
      });
      return c;
    }, TX_OPTIONS);
  } catch (err) {
    duplicatePhone(err);
  }
}

/** Soft delete: past sales keep their customer; the phone number is freed for reuse. */
export async function deleteCustomer(ctx: AppContext, id: string) {
  return prisma.$transaction(async (tx) => {
    const cur = await tx.customer.findFirst({ where: { id, tenantId: ctx.tenantId, deletedAt: null } });
    if (!cur) throw new UserError("Pelanggan tidak ditemukan");
    const unpaid = await tx.sale.count({ where: { customerId: id, paymentStatus: { in: ["UNPAID", "PARTIAL"] }, status: { notIn: ["VOIDED", "OPEN"] } } });
    if (unpaid) throw new UserError("Pelanggan masih punya transaksi yang belum lunas");
    await tx.customer.update({ where: { id }, data: { deletedAt: new Date(), phone: null, note: [cur.note, cur.phone ? `HP lama: ${cur.phone}` : null].filter(Boolean).join(" · ") || null } });
    await tx.auditLog.create({
      data: { tenantId: ctx.tenantId, actorId: ctx.membershipId, actorUserId: ctx.userId, action: "customer.delete", entityType: "Customer", entityId: id, before: { name: cur.name, phone: cur.phone } },
    });
  }, TX_OPTIONS);
}
