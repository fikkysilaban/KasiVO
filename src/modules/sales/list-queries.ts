import "server-only";
import { prisma } from "@/lib/db";
import { can, type AppContext } from "@/lib/session";
import type { PaymentMethodType, Prisma, SaleStatus } from "@/generated/prisma/client";

export const SALE_PAGE_SIZE = 30;

export const SALE_STATUS_LABELS: Record<SaleStatus, string> = {
  OPEN: "Ditahan",
  COMPLETED: "Lunas",
  VOIDED: "Dibatalkan",
  PARTIALLY_REFUNDED: "Refund sebagian",
  REFUNDED: "Dikembalikan",
};

export type SaleFilter = { from?: string; to?: string; status?: SaleStatus; method?: PaymentMethodType; cashierId?: string; q?: string; page?: number };

/** Cashiers without sale.view.all only ever see their own sales (TRX-01). */
function scope(ctx: AppContext): Prisma.SaleWhereInput {
  return { tenantId: ctx.tenantId, outletId: ctx.activeOutletId, ...(can(ctx, "sale.view.all") ? {} : { cashierId: ctx.membershipId }) };
}

export async function listSales(ctx: AppContext, f: SaleFilter) {
  const page = Math.max(1, f.page ?? 1);
  const date = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00.000Z`) : undefined);
  const where: Prisma.SaleWhereInput = {
    ...scope(ctx),
    status: f.status ?? { not: "OPEN" },
    ...(date(f.from) || date(f.to) ? { businessDate: { ...(date(f.from) ? { gte: date(f.from) } : {}), ...(date(f.to) ? { lte: date(f.to) } : {}) } } : {}),
    ...(f.method ? { payments: { some: { method: f.method } } } : {}),
    ...(f.cashierId && can(ctx, "sale.view.all") ? { cashierId: f.cashierId } : {}),
    ...(f.q ? { number: { contains: f.q.trim(), mode: "insensitive" } } : {}),
  };
  const [total, agg, rows] = await Promise.all([
    prisma.sale.count({ where }),
    prisma.sale.aggregate({ where: { ...where, status: where.status === "VOIDED" ? "VOIDED" : { notIn: ["OPEN", "VOIDED"] } }, _sum: { total: true } }),
    prisma.sale.findMany({
      where, orderBy: { createdAt: "desc" }, skip: (page - 1) * SALE_PAGE_SIZE, take: SALE_PAGE_SIZE,
      select: {
        id: true, number: true, status: true, paymentStatus: true, total: true, createdAt: true,
        cashier: { select: { user: { select: { name: true } } } },
      customer: { select: { id: true, name: true } },
        payments: { select: { method: true } },
        _count: { select: { items: true } },
      },
    }),
  ]);
  return { rows, total, sum: (agg._sum.total ?? 0).toString(), page, pages: Math.max(1, Math.ceil(total / SALE_PAGE_SIZE)) };
}

export async function listCashiers(ctx: AppContext) {
  if (!can(ctx, "sale.view.all")) return [];
  return prisma.membership.findMany({ where: { tenantId: ctx.tenantId }, orderBy: { createdAt: "asc" }, select: { id: true, user: { select: { name: true } } } });
}

export async function getSaleDetail(ctx: AppContext, id: string) {
  return prisma.sale.findFirst({
    where: { ...scope(ctx), id },
    select: {
      id: true, number: true, status: true, businessDate: true, createdAt: true, completedAt: true, voidReason: true, voidedAt: true, note: true,
      subtotal: true, discountAmount: true, discountType: true, discountValue: true, taxMode: true, taxName: true, taxRate: true, taxAmount: true,
      serviceCharge: true, roundingAmount: true, total: true, totalCost: true, changeAmount: true, amountPaid: true, paymentStatus: true, receiptToken: true,
      cashier: { select: { user: { select: { name: true } } } },
      customer: { select: { id: true, name: true } },
      items: { orderBy: { id: "asc" }, select: { id: true, productName: true, variantName: true, sku: true, quantity: true, quantityRefunded: true, unitPrice: true, discountAmount: true, lineTotal: true, note: true } },
      payments: {
        orderBy: { paidAt: "asc" },
        select: { id: true, method: true, amount: true, tendered: true, reference: true, paidAt: true, idempotencyKey: true, note: true, receivedBy: { select: { user: { select: { name: true } } } } },
      },
      refunds: {
        orderBy: { createdAt: "asc" },
        select: { id: true, number: true, amount: true, method: true, reason: true, restock: true, createdAt: true, createdBy: { select: { user: { select: { name: true } } } }, items: { select: { saleItemId: true, quantity: true } } },
      },
      outlet: { select: { timezone: true } },
    },
  });
}
