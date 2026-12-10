/** Suppliers and purchase orders (BIZ-01, INV-06). Receiving goes through applyStockMovement only. */
import { prisma } from "@/lib/db";
import { UserError } from "@/lib/errors";
import type { AppContext } from "@/lib/session";
import { money, round, sum } from "@/lib/money";
import { nextDocumentNumber } from "@/lib/sequence";
import { Prisma } from "@/generated/prisma/client";
import { TX_OPTIONS } from "@/modules/tenancy/service";
import { applyStockMovement, updateAverageCost } from "@/modules/inventory/service";
import type { PurchaseOrderInput, ReceiveInput, SupplierInput } from "./schemas";

type Tx = Prisma.TransactionClient;

const OPEN_PO = ["DRAFT", "ORDERED", "PARTIALLY_RECEIVED"] as const;

function audit(tx: Tx, ctx: AppContext, action: string, entityType: string, entityId: string, data: { before?: unknown; after?: unknown }) {
  return tx.auditLog.create({
    data: {
      tenantId: ctx.tenantId, actorId: ctx.membershipId, actorUserId: ctx.userId, action, entityType, entityId,
      before: (data.before ?? undefined) as object | undefined, after: (data.after ?? undefined) as object | undefined,
    },
  });
}

export async function saveSupplier(ctx: AppContext, input: SupplierInput) {
  const data = {
    name: input.name, contactName: input.contactName ?? null, phone: input.phone ?? null, email: input.email ?? null,
    address: input.address ?? null, npwp: input.npwp ?? null, note: input.note ?? null,
  };
  return prisma.$transaction(async (tx) => {
    if (input.id) {
      const cur = await tx.supplier.findFirst({ where: { id: input.id, tenantId: ctx.tenantId, deletedAt: null } });
      if (!cur) throw new UserError("Pemasok tidak ditemukan");
      const s = await tx.supplier.update({ where: { id: cur.id }, data });
      await audit(tx, ctx, "supplier.update", "Supplier", s.id, { before: { name: cur.name, phone: cur.phone }, after: { name: s.name, phone: s.phone } });
      return s;
    }
    const s = await tx.supplier.create({ data: { tenantId: ctx.tenantId, ...data } });
    await audit(tx, ctx, "supplier.create", "Supplier", s.id, { after: { name: s.name, phone: s.phone } });
    return s;
  }, TX_OPTIONS);
}

export async function deleteSupplier(ctx: AppContext, id: string) {
  return prisma.$transaction(async (tx) => {
    const cur = await tx.supplier.findFirst({ where: { id, tenantId: ctx.tenantId, deletedAt: null } });
    if (!cur) throw new UserError("Pemasok tidak ditemukan");
    const open = await tx.purchaseOrder.count({ where: { supplierId: id, status: { in: [...OPEN_PO] } } });
    if (open) throw new UserError("Pemasok masih punya PO yang belum selesai. Selesaikan atau batalkan dulu.");
    await tx.supplier.update({ where: { id }, data: { deletedAt: new Date() } });
    await audit(tx, ctx, "supplier.delete", "Supplier", id, { before: { name: cur.name } });
  }, TX_OPTIONS);
}

/** Create or edit (draft only) a purchase order in the active outlet. Totals are computed here. */
export async function savePurchaseOrder(ctx: AppContext, input: PurchaseOrderInput) {
  return prisma.$transaction(async (tx) => {
    const supplier = await tx.supplier.findFirst({ where: { id: input.supplierId, tenantId: ctx.tenantId, deletedAt: null }, select: { id: true } });
    if (!supplier) throw new UserError("Pemasok tidak ditemukan");
    const ids = input.lines.map((l) => l.variantId);
    const variants = await tx.productVariant.findMany({
      where: { id: { in: ids }, tenantId: ctx.tenantId, deletedAt: null, product: { deletedAt: null, trackStock: true } },
      select: { id: true },
    });
    if (variants.length !== ids.length) throw new UserError("Ada produk yang tidak ditemukan atau stoknya tidak dilacak");

    const items = input.lines.map((l) => ({
      variantId: l.variantId, quantityOrdered: l.quantity, unitCost: l.unitCost,
      lineTotal: round(money(l.quantity).times(l.unitCost)).toFixed(2),
    }));
    const total = sum(items.map((i) => money(i.lineTotal))).toFixed(2);
    const status = input.submit === "order" ? "ORDERED" : "DRAFT";
    const expectedAt = input.expectedAt ? new Date(`${input.expectedAt}T00:00:00Z`) : null;

    if (input.id) {
      const [row] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "PurchaseOrder" WHERE id = ${input.id} AND "tenantId" = ${ctx.tenantId} FOR UPDATE`;
      const cur = row && (await tx.purchaseOrder.findUnique({ where: { id: row.id } }));
      if (!cur || !ctx.outlets.some((o) => o.id === cur.outletId)) throw new UserError("PO tidak ditemukan");
      if (cur.status !== "DRAFT") throw new UserError("Hanya PO draf yang bisa diubah");
      await tx.purchaseOrderItem.deleteMany({ where: { purchaseOrderId: cur.id } });
      const po = await tx.purchaseOrder.update({
        where: { id: cur.id },
        data: { supplierId: supplier.id, expectedAt, note: input.note ?? null, subtotal: total, total, status, items: { create: items } },
      });
      await audit(tx, ctx, "purchase.update", "PurchaseOrder", po.id, { before: { total: cur.total.toFixed(2) }, after: { number: po.number, total, status, lines: items.length } });
      return po;
    }

    const outlet = await tx.outlet.findFirstOrThrow({ where: { id: ctx.activeOutletId, tenantId: ctx.tenantId } });
    const { number, businessDate: orderDate } = await nextDocumentNumber(tx, {
      tenantId: ctx.tenantId, outletId: outlet.id, outletCode: outlet.code, type: "PURCHASE_ORDER", timezone: outlet.timezone,
    });
    const po = await tx.purchaseOrder.create({
      data: {
        tenantId: ctx.tenantId, outletId: outlet.id, supplierId: supplier.id, number, status, orderDate, expectedAt,
        subtotal: total, total, note: input.note ?? null, createdById: ctx.membershipId, items: { create: items },
      },
    });
    await audit(tx, ctx, "purchase.create", "PurchaseOrder", po.id, { after: { number, total, status, lines: items.length } });
    return po;
  }, TX_OPTIONS);
}

async function lockPo(tx: Tx, ctx: AppContext, id: string) {
  const [row] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "PurchaseOrder" WHERE id = ${id} AND "tenantId" = ${ctx.tenantId} FOR UPDATE`;
  if (!row) throw new UserError("PO tidak ditemukan");
  const po = await tx.purchaseOrder.findUniqueOrThrow({ where: { id: row.id }, include: { items: true, outlet: { select: { timezone: true } } } });
  if (!ctx.outlets.some((o) => o.id === po.outletId)) throw new UserError("PO tidak ditemukan");
  return po;
}

/** Status changes: order (draft → dipesan), cancel (nothing received yet), close (stop waiting for the rest). */
export async function changePurchaseOrderStatus(ctx: AppContext, id: string, action: "order" | "cancel" | "close") {
  return prisma.$transaction(async (tx) => {
    const po = await lockPo(tx, ctx, id);
    const received = po.items.some((i) => i.quantityReceived.greaterThan(0));
    let status: "ORDERED" | "CANCELLED" | "RECEIVED";
    if (action === "order") {
      if (po.status !== "DRAFT") throw new UserError("PO ini sudah dipesan");
      status = "ORDERED";
    } else if (action === "cancel") {
      if (po.status !== "DRAFT" && po.status !== "ORDERED") throw new UserError("PO ini tidak bisa dibatalkan");
      if (received) throw new UserError("Sudah ada barang diterima; gunakan Selesaikan PO");
      status = "CANCELLED";
    } else {
      if (po.status !== "PARTIALLY_RECEIVED") throw new UserError("Hanya PO yang diterima sebagian yang bisa diselesaikan");
      status = "RECEIVED";
    }
    await tx.purchaseOrder.update({ where: { id: po.id }, data: { status } });
    await audit(tx, ctx, `purchase.${action}`, "PurchaseOrder", po.id, { before: { status: po.status }, after: { number: po.number, status } });
    return status;
  }, TX_OPTIONS);
}

/**
 * Receive goods (full or partial). Each line adds stock in the PO's outlet as PURCHASE_RECEIVE,
 * updates the weighted average cost with the actual unit cost, and the PO status follows.
 * The same form key never posts twice.
 */
export async function receivePurchaseOrder(ctx: AppContext, input: ReceiveInput) {
  return prisma.$transaction(async (tx) => {
    const po = await lockPo(tx, ctx, input.purchaseOrderId);
    const dup = await tx.auditLog.findFirst({ where: { tenantId: ctx.tenantId, entityId: po.id, action: "purchase.receive", after: { path: ["key"], equals: input.key } } });
    if (dup) return { status: po.status, lines: 0, duplicate: true };
    if (po.status === "CANCELLED" || po.status === "RECEIVED") throw new UserError("PO ini sudah ditutup");

    const byId = new Map(po.items.map((i) => [i.id, i]));
    const lines = input.lines.filter((l) => Number(l.quantity) > 0).map((l) => {
      const item = byId.get(l.itemId);
      if (!item) throw new UserError("Barang tidak ada di PO ini");
      const left = item.quantityOrdered.minus(item.quantityReceived);
      if (money(l.quantity).greaterThan(left)) throw new UserError(`Jumlah diterima melebihi sisa pesanan (${left.toString()})`);
      return { item, quantity: l.quantity, unitCost: l.unitCost ?? item.unitCost.toFixed(2) };
    }).sort((a, b) => a.item.variantId.localeCompare(b.item.variantId));

    const costChanges: unknown[] = [];
    for (const l of lines) {
      await applyStockMovement(tx, {
        tenantId: ctx.tenantId, outletId: po.outletId, variantId: l.item.variantId, delta: l.quantity, type: "PURCHASE_RECEIVE",
        unitCost: l.unitCost, referenceType: "PurchaseOrder", referenceId: po.id, note: input.note ? `${po.number} · ${input.note}` : po.number, createdById: ctx.membershipId,
      });
      const change = await updateAverageCost(tx, ctx, l.item.variantId, l.quantity, l.unitCost);
      if (change) costChanges.push({ variantId: l.item.variantId, ...change });
      await tx.purchaseOrderItem.update({ where: { id: l.item.id }, data: { quantityReceived: { increment: l.quantity } } });
    }
    const after = await tx.purchaseOrderItem.findMany({ where: { purchaseOrderId: po.id }, select: { quantityOrdered: true, quantityReceived: true } });
    const status = after.every((i) => i.quantityReceived.greaterThanOrEqualTo(i.quantityOrdered)) ? "RECEIVED" : "PARTIALLY_RECEIVED";
    await tx.purchaseOrder.update({ where: { id: po.id }, data: { status } });
    await audit(tx, ctx, "purchase.receive", "PurchaseOrder", po.id, {
      after: { key: input.key, number: po.number, status, lines: lines.map((l) => ({ itemId: l.item.id, quantity: l.quantity, unitCost: l.unitCost })), costChanges },
    });
    return { status, lines: lines.length, duplicate: false };
  }, TX_OPTIONS);
}

