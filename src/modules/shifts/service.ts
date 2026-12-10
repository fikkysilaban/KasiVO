import { prisma } from "@/lib/db";
import { UserError } from "@/lib/errors";
import type { AppContext } from "@/lib/session";
import { money } from "@/lib/money";
import type { Prisma } from "@/generated/prisma/client";
import { TX_OPTIONS } from "@/modules/tenancy/service";

type Db = Prisma.TransactionClient | typeof prisma;

export function findOpenShift(db: Db, ctx: Pick<AppContext, "tenantId" | "activeOutletId" | "membershipId">) {
  return db.cashierShift.findFirst({
    where: { tenantId: ctx.tenantId, outletId: ctx.activeOutletId, cashierId: ctx.membershipId, status: "OPEN" },
    orderBy: { openedAt: "desc" },
  });
}

/** Cash that should be in the drawer: opening cash + cash taken on completed sales − cash refunds. */
export async function expectedCash(db: Db, shift: { id: string; openingCash: Prisma.Decimal }) {
  const [cashIn] = await db.$queryRaw<{ total: Prisma.Decimal | null }[]>`
    SELECT sum(p.amount) AS total FROM "SalePayment" p JOIN "Sale" s ON s.id = p."saleId"
    WHERE s."shiftId" = ${shift.id} AND p.method = 'CASH' AND p.status = 'SUCCEEDED' AND s.status <> 'VOIDED'`;
  const [cashOut] = await db.$queryRaw<{ total: Prisma.Decimal | null }[]>`
    SELECT sum(r."amount") AS total FROM "Refund" r WHERE r."shiftId" = ${shift.id} AND r.method = 'CASH'`;
  return money(shift.openingCash).plus(cashIn.total ?? 0).minus(cashOut.total ?? 0);
}

export async function openShift(ctx: AppContext, openingCash: string) {
  return prisma.$transaction(async (tx) => {
    // Serialize per cashier so a double click cannot open two shifts.
    await tx.$queryRaw`SELECT id FROM "Membership" WHERE id = ${ctx.membershipId} FOR UPDATE`;
    if (await findOpenShift(tx, ctx)) throw new UserError("Shift Anda di outlet ini sudah dibuka");
    const shift = await tx.cashierShift.create({
      data: { tenantId: ctx.tenantId, outletId: ctx.activeOutletId, cashierId: ctx.membershipId, openingCash },
    });
    await tx.auditLog.create({
      data: { tenantId: ctx.tenantId, actorId: ctx.membershipId, actorUserId: ctx.userId, action: "shift.open", entityType: "CashierShift", entityId: shift.id, after: { openingCash } },
    });
    return shift;
  }, TX_OPTIONS);
}

export async function closeShift(ctx: AppContext, input: { shiftId: string; countedCash: string; note?: string }) {
  return prisma.$transaction(async (tx) => {
    const [locked] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "CashierShift" WHERE id = ${input.shiftId} AND "tenantId" = ${ctx.tenantId} AND status = 'OPEN' FOR UPDATE`;
    if (!locked) throw new UserError("Shift tidak ditemukan atau sudah ditutup");
    const shift = await tx.cashierShift.findUniqueOrThrow({ where: { id: locked.id } });
    const canCloseOthers = ctx.permissions.has("shift.manage");
    if (shift.cashierId !== ctx.membershipId && !canCloseOthers) throw new UserError("Anda hanya bisa menutup shift sendiri");
    const expected = await expectedCash(tx, shift);
    const difference = money(input.countedCash).minus(expected);
    const closed = await tx.cashierShift.update({
      where: { id: shift.id },
      data: { status: "CLOSED", closedAt: new Date(), expectedCash: expected.toFixed(2), countedCash: input.countedCash, difference: difference.toFixed(2), note: input.note ?? null },
    });
    await tx.auditLog.create({
      data: {
        tenantId: ctx.tenantId, actorId: ctx.membershipId, actorUserId: ctx.userId, action: "shift.close", entityType: "CashierShift", entityId: shift.id,
        after: { expectedCash: expected.toFixed(2), countedCash: input.countedCash, difference: difference.toFixed(2) },
      },
    });
    return closed;
  }, TX_OPTIONS);
}
