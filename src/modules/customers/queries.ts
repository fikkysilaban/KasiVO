import "server-only";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { normalizePhone } from "./schemas";
import { money, type Money } from "@/lib/money";

export const CUSTOMER_PAGE_SIZE = 30;
const SOLD = ["COMPLETED", "PARTIALLY_REFUNDED", "REFUNDED"] as const;

function searchWhere(tenantId: string, q?: string): Prisma.CustomerWhereInput {
  const s = q?.trim();
  const digits = s ? normalizePhone(s) : "";
  return {
    tenantId, deletedAt: null,
    ...(s ? { OR: [{ name: { contains: s, mode: "insensitive" } }, ...(digits.length >= 3 ? [{ phone: { contains: digits } }] : []), { email: { contains: s, mode: "insensitive" } }] } : {}),
  };
}

/** Customer list with number of purchases, total spend (net of refunds) and last purchase. */
export async function listCustomers(tenantId: string, f: { q?: string; page?: number }) {
  const page = Math.max(1, f.page ?? 1);
  const where = searchWhere(tenantId, f.q);
  const [total, rows] = await Promise.all([
    prisma.customer.count({ where }),
    prisma.customer.findMany({ where, orderBy: { name: "asc" }, skip: (page - 1) * CUSTOMER_PAGE_SIZE, take: CUSTOMER_PAGE_SIZE, select: { id: true, name: true, phone: true, email: true } }),
  ]);
  const stats = await customerStats(tenantId, rows.map((r) => r.id));
  return { total, page, pages: Math.max(1, Math.ceil(total / CUSTOMER_PAGE_SIZE)), rows: rows.map((r) => ({ ...r, ...(stats.get(r.id) ?? { count: 0, spend: "0", due: "0", last: null }) })) };
}

async function customerStats(tenantId: string, ids: string[]) {
  if (!ids.length) return new Map<string, { count: number; spend: string; due: string; last: Date | null }>();
  const [sales, refunds] = await Promise.all([
    prisma.sale.groupBy({
      by: ["customerId"], where: { tenantId, customerId: { in: ids }, status: { in: [...SOLD] } },
      _count: true, _sum: { total: true, amountPaid: true, changeAmount: true }, _max: { completedAt: true },
    }),
    prisma.refund.groupBy({ by: ["saleId"], where: { tenantId, sale: { customerId: { in: ids } } }, _sum: { amount: true } }).then(async (r) => {
      const saleCustomers = await prisma.sale.findMany({ where: { id: { in: r.map((x) => x.saleId) } }, select: { id: true, customerId: true } });
      const map = new Map<string, Money>();
      for (const x of r) {
        const c = saleCustomers.find((s) => s.id === x.saleId)?.customerId;
        if (c) map.set(c, (map.get(c) ?? money(0)).plus(x._sum.amount ?? 0));
      }
      return map;
    }),
  ]);
  const dues = await prisma.sale.findMany({
    where: { tenantId, customerId: { in: ids }, paymentStatus: { in: ["UNPAID", "PARTIAL"] }, status: { notIn: ["VOIDED", "OPEN"] } },
    select: { customerId: true, total: true, amountPaid: true, changeAmount: true },
  });
  const due = new Map<string, Money>();
  for (const d of dues) if (d.customerId) due.set(d.customerId, (due.get(d.customerId) ?? money(0)).plus(money(d.total).minus(d.amountPaid).plus(d.changeAmount)));
  return new Map(sales.map((s) => [s.customerId!, {
    count: s._count,
    spend: money(s._sum.total ?? 0).minus(refunds.get(s.customerId!) ?? 0).toFixed(2),
    due: (due.get(s.customerId!) ?? money(0)).toFixed(2),
    last: s._max.completedAt,
  }]));
}

export async function getCustomer(tenantId: string, id: string) {
  const c = await prisma.customer.findFirst({ where: { id, tenantId, deletedAt: null } });
  if (!c) return null;
  const [stats, sales, points] = await Promise.all([
    customerStats(tenantId, [id]),
    prisma.sale.findMany({
      where: { tenantId, customerId: id, status: { not: "OPEN" } }, orderBy: { createdAt: "desc" }, take: 50,
      select: { id: true, number: true, status: true, paymentStatus: true, total: true, createdAt: true, outlet: { select: { name: true, timezone: true } } },
    }),
    prisma.loyaltyEntry.findMany({ where: { tenantId, customerId: id }, orderBy: { createdAt: "desc" }, take: 30 }),
  ]);
  return { customer: c, stats: stats.get(id) ?? { count: 0, spend: "0", due: "0", last: null }, sales, points };
}

/** POS customer search: name or phone, top 8. */
export async function searchCustomers(tenantId: string, q: string) {
  if (q.trim().length < 2) return [];
  return prisma.customer.findMany({ where: searchWhere(tenantId, q), orderBy: { name: "asc" }, take: 8, select: { id: true, name: true, phone: true, points: true } });
}
