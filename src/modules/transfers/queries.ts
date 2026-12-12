import "server-only";
import { prisma } from "@/lib/db";
import type { AppContext } from "@/lib/session";
import type { StockTransferStatus } from "@/generated/prisma/client";

const PAGE = 25;

/** Transfers that leave or arrive at the active outlet. */
export async function listTransfers(ctx: AppContext, f: { direction?: "in" | "out"; status?: StockTransferStatus; page?: number }) {
  const o = ctx.activeOutletId;
  const where = {
    tenantId: ctx.tenantId,
    ...(f.direction === "in" ? { toOutletId: o } : f.direction === "out" ? { fromOutletId: o } : { OR: [{ fromOutletId: o }, { toOutletId: o }] }),
    ...(f.status ? { status: f.status } : {}),
  };
  const page = Math.max(1, f.page ?? 1);
  const [total, rows, incoming] = await Promise.all([
    prisma.stockTransfer.count({ where }),
    prisma.stockTransfer.findMany({
      where, orderBy: { sentAt: "desc" }, skip: (page - 1) * PAGE, take: PAGE,
      include: { fromOutlet: { select: { name: true } }, toOutlet: { select: { name: true } }, _count: { select: { items: true } } },
    }),
    prisma.stockTransfer.count({ where: { tenantId: ctx.tenantId, toOutletId: o, status: "SENT" } }),
  ]);
  return { rows, total, page, pages: Math.max(1, Math.ceil(total / PAGE)), incoming };
}

export async function getTransfer(ctx: AppContext, id: string) {
  const ids = ctx.outlets.map((x) => x.id);
  const t = await prisma.stockTransfer.findFirst({
    where: { id, tenantId: ctx.tenantId, OR: [{ fromOutletId: { in: ids } }, { toOutletId: { in: ids } }] },
    include: {
      fromOutlet: { select: { id: true, name: true, code: true } },
      toOutlet: { select: { id: true, name: true, code: true } },
      items: { include: { variant: { select: { name: true, sku: true, product: { select: { name: true, unit: true } } } } } },
    },
  });
  if (!t) return null;
  const memberIds = [t.sentById, t.receivedById, t.cancelledById].filter((x): x is string => Boolean(x));
  const members = await prisma.membership.findMany({ where: { id: { in: memberIds } }, select: { id: true, user: { select: { name: true } } } });
  const who = (mid: string | null) => members.find((m) => m.id === mid)?.user.name ?? null;
  return { ...t, sentBy: who(t.sentById), receivedBy: who(t.receivedById), cancelledBy: who(t.cancelledById) };
}

/** Active outlets other than the current one, as transfer destinations (any outlet of the tenant, not only the member's). */
export async function listDestinations(ctx: AppContext) {
  return prisma.outlet.findMany({
    where: { tenantId: ctx.tenantId, isActive: true, deletedAt: null, id: { not: ctx.activeOutletId } },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, code: true },
  });
}
