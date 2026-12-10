import "server-only";
import { prisma } from "@/lib/db";
import type { AppContext } from "@/lib/session";
import type { Prisma, PurchaseOrderStatus } from "@/generated/prisma/client";
import { money, sum } from "@/lib/money";
import { normalizePhone } from "@/modules/customers/schemas";

export const SUPPLIER_PAGE_SIZE = 30;
export const PO_PAGE_SIZE = 30;
const OPEN_PO: PurchaseOrderStatus[] = ["DRAFT", "ORDERED", "PARTIALLY_RECEIVED"];
const label = (v: { name: string | null; product: { name: string } }) => (v.name ? `${v.product.name} (${v.name})` : v.product.name);

export async function listSuppliers(tenantId: string, f: { q?: string; page?: number }) {
  const page = Math.max(1, f.page ?? 1);
  const s = f.q?.trim();
  const digits = s ? normalizePhone(s) : "";
  const where: Prisma.SupplierWhereInput = {
    tenantId, deletedAt: null,
    ...(s ? { OR: [{ name: { contains: s, mode: "insensitive" } }, { contactName: { contains: s, mode: "insensitive" } }, ...(digits.length >= 3 ? [{ phone: { contains: digits } }] : [])] } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.supplier.count({ where }),
    prisma.supplier.findMany({
      where, orderBy: { name: "asc" }, skip: (page - 1) * SUPPLIER_PAGE_SIZE, take: SUPPLIER_PAGE_SIZE,
      select: {
        id: true, name: true, contactName: true, phone: true,
        _count: { select: { purchaseOrders: { where: { status: { in: OPEN_PO } } } } },
      },
    }),
  ]);
  return { total, page, pages: Math.max(1, Math.ceil(total / SUPPLIER_PAGE_SIZE)), rows };
}

export async function getSupplier(ctx: AppContext, id: string) {
  const supplier = await prisma.supplier.findFirst({ where: { id, tenantId: ctx.tenantId, deletedAt: null } });
  if (!supplier) return null;
  const orders = await prisma.purchaseOrder.findMany({
    where: { supplierId: id, tenantId: ctx.tenantId, outletId: { in: ctx.outlets.map((o) => o.id) } },
    orderBy: { createdAt: "desc" }, take: 50,
    select: { id: true, number: true, status: true, orderDate: true, total: true, outlet: { select: { name: true } } },
  });
  const spent = await prisma.purchaseOrder.aggregate({ where: { supplierId: id, tenantId: ctx.tenantId, status: { in: ["RECEIVED", "PARTIALLY_RECEIVED"] } }, _sum: { total: true }, _count: true });
  return { supplier, orders, stats: { count: spent._count, total: (spent._sum.total ?? 0).toString() } };
}

export function supplierOptions(tenantId: string) {
  return prisma.supplier.findMany({ where: { tenantId, deletedAt: null }, orderBy: { name: "asc" }, take: 1000, select: { id: true, name: true } });
}

export type PoFilter = { q?: string; status?: PurchaseOrderStatus; supplierId?: string; page?: number };

export async function listPurchaseOrders(ctx: AppContext, f: PoFilter) {
  const page = Math.max(1, f.page ?? 1);
  const q = f.q?.trim();
  const where: Prisma.PurchaseOrderWhereInput = {
    tenantId: ctx.tenantId, outletId: ctx.activeOutletId,
    ...(f.status ? { status: f.status } : {}),
    ...(f.supplierId ? { supplierId: f.supplierId } : {}),
    ...(q ? { OR: [{ number: { contains: q, mode: "insensitive" } }, { supplier: { name: { contains: q, mode: "insensitive" } } }] } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.purchaseOrder.count({ where }),
    prisma.purchaseOrder.findMany({
      where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PO_PAGE_SIZE, take: PO_PAGE_SIZE,
      select: { id: true, number: true, status: true, orderDate: true, expectedAt: true, total: true, supplier: { select: { id: true, name: true } }, _count: { select: { items: true } } },
    }),
  ]);
  return { total, page, pages: Math.max(1, Math.ceil(total / PO_PAGE_SIZE)), rows };
}

export async function getPurchaseOrder(ctx: AppContext, id: string) {
  const po = await prisma.purchaseOrder.findFirst({
    where: { id, tenantId: ctx.tenantId, outletId: { in: ctx.outlets.map((o) => o.id) } },
    include: {
      supplier: { select: { id: true, name: true, contactName: true, phone: true, address: true } },
      outlet: { select: { name: true, address: true, phone: true, timezone: true } },
      items: {
        orderBy: { id: "asc" },
        include: { variant: { select: { id: true, name: true, sku: true, product: { select: { name: true, unit: true } } } } },
      },
    },
  });
  if (!po) return null;
  const receipts = await prisma.stockMovement.findMany({
    where: { tenantId: ctx.tenantId, referenceType: "PurchaseOrder", referenceId: po.id, type: "PURCHASE_RECEIVE" },
    orderBy: { createdAt: "asc" },
    select: { id: true, variantId: true, quantityDelta: true, unitCost: true, createdAt: true, note: true, createdBy: { select: { user: { select: { name: true } } } } },
  });
  const labels = new Map(po.items.map((i) => [i.variantId, label(i.variant)]));
  const createdBy = po.createdById ? await prisma.membership.findUnique({ where: { id: po.createdById }, select: { user: { select: { name: true } } } }) : null;
  return {
    po,
    createdByName: createdBy?.user.name ?? null,
    items: po.items.map((i) => ({ ...i, label: label(i.variant), left: i.quantityOrdered.minus(i.quantityReceived) })),
    receipts: receipts.map((r) => ({ ...r, label: labels.get(r.variantId) ?? "-", value: money(r.quantityDelta).times(r.unitCost ?? 0) })),
    receivedValue: sum(receipts.map((r) => money(r.quantityDelta).times(r.unitCost ?? 0))).toFixed(2),
  };
}
