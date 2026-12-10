import "server-only";
import { prisma } from "@/lib/db";
import type { AppContext } from "@/lib/session";
import { money, sum } from "@/lib/money";
import { saleDue } from "./service";

export type ReceivableFilter = { q?: string; customerId?: string; overdueDays?: number };

/** Unpaid and partly paid sales in the outlets the user can access, oldest first. */
export async function listReceivables(ctx: AppContext, f: ReceivableFilter) {
  const q = f.q?.trim();
  const rows = await prisma.sale.findMany({
    where: {
      tenantId: ctx.tenantId, outletId: { in: ctx.outlets.map((o) => o.id) },
      paymentStatus: { in: ["UNPAID", "PARTIAL"] }, status: { in: ["COMPLETED", "PARTIALLY_REFUNDED"] },
      ...(f.customerId ? { customerId: f.customerId } : {}),
      ...(q ? { OR: [{ number: { contains: q, mode: "insensitive" } }, { customer: { name: { contains: q, mode: "insensitive" } } }, { customer: { phone: { contains: q } } }] } : {}),
    },
    orderBy: { completedAt: "asc" },
    take: 500,
    select: {
      id: true, number: true, total: true, amountPaid: true, changeAmount: true, paymentStatus: true, completedAt: true, createdAt: true,
      outlet: { select: { name: true, timezone: true } }, customer: { select: { id: true, name: true, phone: true } },
    },
  });
  const now = Date.now();
  const items = rows.map((r) => {
    const at = r.completedAt ?? r.createdAt;
    return { ...r, due: saleDue(r).toFixed(2), paid: money(r.amountPaid).minus(r.changeAmount).toFixed(2), ageDays: Math.floor((now - at.getTime()) / 86_400_000) };
  });
  const filtered = f.overdueDays ? items.filter((i) => i.ageDays >= f.overdueDays!) : items;
  const byCustomer = new Map<string, { id: string; name: string; phone: string | null; due: string; count: number }>();
  for (const i of filtered) {
    if (!i.customer) continue;
    const c = byCustomer.get(i.customer.id) ?? { ...i.customer, due: "0", count: 0 };
    byCustomer.set(i.customer.id, { ...c, due: money(c.due).plus(i.due).toFixed(2), count: c.count + 1 });
  }
  return {
    rows: filtered,
    total: sum(filtered.map((i) => money(i.due))).toFixed(2),
    customers: [...byCustomer.values()].sort((a, b) => money(b.due).comparedTo(money(a.due))),
  };
}
