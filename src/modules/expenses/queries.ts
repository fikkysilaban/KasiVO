import "server-only";
import { prisma } from "@/lib/db";
import type { AppContext } from "@/lib/session";
import type { Prisma } from "@/generated/prisma/client";
import { money } from "@/lib/money";

export const EXPENSE_PAGE_SIZE = 50;

export function listExpenseCategories(tenantId: string, includeDeleted = false) {
  return prisma.expenseCategory.findMany({ where: { tenantId, ...(includeDeleted ? {} : { deletedAt: null }) }, orderBy: { name: "asc" }, select: { id: true, name: true, deletedAt: true } });
}

export type ExpenseFilter = { from: string; to: string; categoryId?: string; q?: string; page?: number };

/** Expenses of the active outlet in a date range, with totals per category. */
export async function listExpenses(ctx: AppContext, f: ExpenseFilter) {
  const page = Math.max(1, f.page ?? 1);
  const where: Prisma.ExpenseWhereInput = {
    tenantId: ctx.tenantId, outletId: ctx.activeOutletId, deletedAt: null,
    businessDate: { gte: new Date(`${f.from}T00:00:00Z`), lte: new Date(`${f.to}T00:00:00Z`) },
    ...(f.categoryId ? { categoryId: f.categoryId } : {}),
    ...(f.q?.trim() ? { description: { contains: f.q.trim(), mode: "insensitive" } } : {}),
  };
  const [count, rows, byCategory] = await Promise.all([
    prisma.expense.count({ where }),
    prisma.expense.findMany({
      where, orderBy: [{ businessDate: "desc" }, { createdAt: "desc" }], skip: (page - 1) * EXPENSE_PAGE_SIZE, take: EXPENSE_PAGE_SIZE,
      select: {
        id: true, businessDate: true, amount: true, method: true, description: true, attachmentUrl: true, createdAt: true,
        category: { select: { id: true, name: true } }, createdBy: { select: { user: { select: { name: true } } } },
      },
    }),
    prisma.expense.groupBy({ by: ["categoryId"], where, _sum: { amount: true }, _count: true }),
  ]);
  const cats = await prisma.expenseCategory.findMany({ where: { id: { in: byCategory.map((c) => c.categoryId) } }, select: { id: true, name: true } });
  const names = new Map(cats.map((c) => [c.id, c.name]));
  const totals = byCategory
    .map((c) => ({ id: c.categoryId, name: names.get(c.categoryId) ?? "-", total: (c._sum.amount ?? 0).toString(), count: c._count }))
    .sort((a, b) => Number(b.total) - Number(a.total));
  const total = totals.reduce((a, c) => a.plus(c.total), money(0)).toFixed(2);
  return { rows, count, total, totals, page, pages: Math.max(1, Math.ceil(count / EXPENSE_PAGE_SIZE)) };
}

export function getExpense(ctx: AppContext, id: string) {
  return prisma.expense.findFirst({
    where: { id, tenantId: ctx.tenantId, deletedAt: null, outletId: { in: ctx.outlets.map((o) => o.id) } },
    include: { category: { select: { name: true } } },
  });
}
