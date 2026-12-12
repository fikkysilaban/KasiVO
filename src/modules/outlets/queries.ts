import "server-only";
import { prisma } from "@/lib/db";
import type { AppContext } from "@/lib/session";

/** Every outlet of the tenant (active and inactive) with today's counts for the management page. */
export async function listOutlets(ctx: AppContext) {
  const outlets = await prisma.outlet.findMany({
    where: { tenantId: ctx.tenantId, deletedAt: null },
    orderBy: [{ isActive: "desc" }, { createdAt: "asc" }],
  });
  const members = await prisma.membership.findMany({
    where: { tenantId: ctx.tenantId, isActive: true },
    select: { allOutlets: true, outlets: { select: { outletId: true } } },
  });
  return outlets.map((o) => ({
    ...o,
    taxRate: o.taxRate.toFixed(2),
    serviceChargeRate: o.serviceChargeRate.toFixed(2),
    memberCount: members.filter((m) => m.allOutlets || m.outlets.some((x) => x.outletId === o.id)).length,
  }));
}
export type OutletRow = Awaited<ReturnType<typeof listOutlets>>[number];
