import "server-only";
import { prisma } from "@/lib/db";
import { can, type AppContext } from "@/lib/session";
import { expectedCash, findOpenShift } from "./service";

export async function getCurrentShift(ctx: AppContext) {
  const shift = await findOpenShift(prisma, ctx);
  if (!shift) return null;
  const [expected, sales] = await Promise.all([
    expectedCash(prisma, shift),
    prisma.sale.aggregate({ where: { shiftId: shift.id, status: { notIn: ["OPEN", "VOIDED"] } }, _sum: { total: true }, _count: true }),
  ]);
  return { ...shift, expected: expected.toFixed(2), salesTotal: (sales._sum.total ?? 0).toString(), salesCount: sales._count };
}

export async function listShifts(ctx: AppContext) {
  return prisma.cashierShift.findMany({
    where: { tenantId: ctx.tenantId, outletId: ctx.activeOutletId, ...(can(ctx, "shift.manage") ? {} : { cashierId: ctx.membershipId }) },
    orderBy: { openedAt: "desc" },
    take: 50,
    select: {
      id: true, status: true, openedAt: true, closedAt: true, openingCash: true, expectedCash: true, countedCash: true, difference: true, note: true, cashierId: true,
      cashier: { select: { user: { select: { name: true } } } },
      _count: { select: { sales: true } },
    },
  });
}
