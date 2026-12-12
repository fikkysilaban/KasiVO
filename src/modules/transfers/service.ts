/**
 * Stock transfers between outlets (multi-outlet, Phase 4).
 * Send: stock leaves the source at once (TRANSFER_OUT). Receive: the destination books what actually arrived
 * (TRANSFER_IN); any shortfall stays recorded on the item. Cancel (only while in transit): stock returns to the source.
 * Cost price is per variant, so a transfer never changes the average cost.
 */
import { prisma } from "@/lib/db";
import { UserError } from "@/lib/errors";
import type { AppContext } from "@/lib/session";
import { money } from "@/lib/money";
import { nextDocumentNumber } from "@/lib/sequence";
import { Prisma } from "@/generated/prisma/client";
import { TX_OPTIONS } from "@/modules/tenancy/service";
import { applyStockMovement } from "@/modules/inventory/service";
import type { ReceiveTransferInput, TransferInput } from "./schemas";

type Tx = Prisma.TransactionClient;

function audit(tx: Tx, ctx: AppContext, action: string, entityId: string, after: unknown) {
  return tx.auditLog.create({
    data: { tenantId: ctx.tenantId, actorId: ctx.membershipId, actorUserId: ctx.userId, action, entityType: "StockTransfer", entityId, after: after as object },
  });
}

async function lockTransfer(tx: Tx, ctx: AppContext, id: string) {
  const [row] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "StockTransfer" WHERE id = ${id} AND "tenantId" = ${ctx.tenantId} FOR UPDATE`;
  if (!row) throw new UserError("Transfer tidak ditemukan");
  return tx.stockTransfer.findUniqueOrThrow({ where: { id }, include: { items: { orderBy: { variantId: "asc" } }, fromOutlet: true, toOutlet: true } });
}

export async function createTransfer(ctx: AppContext, input: TransferInput) {
  const existing = await prisma.stockTransfer.findUnique({ where: { tenantId_idempotencyKey: { tenantId: ctx.tenantId, idempotencyKey: input.key } } });
  if (existing) return existing;
  if (input.toOutletId === ctx.activeOutletId) throw new UserError("Outlet tujuan tidak boleh sama dengan outlet asal");
  try {
    return await prisma.$transaction(async (tx) => {
      const [from, to] = await Promise.all([
        tx.outlet.findFirst({ where: { id: ctx.activeOutletId, tenantId: ctx.tenantId, isActive: true, deletedAt: null } }),
        tx.outlet.findFirst({ where: { id: input.toOutletId, tenantId: ctx.tenantId, isActive: true, deletedAt: null } }),
      ]);
      if (!from) throw new UserError("Outlet asal tidak ditemukan");
      if (!to) throw new UserError("Outlet tujuan tidak ditemukan atau sudah nonaktif");
      const lines = [...input.lines].sort((a, b) => a.variantId.localeCompare(b.variantId));
      const variants = await tx.productVariant.findMany({
        where: { id: { in: lines.map((l) => l.variantId) }, tenantId: ctx.tenantId, deletedAt: null, product: { deletedAt: null, trackStock: true } },
        select: { id: true, costPrice: true },
      });
      if (variants.length !== lines.length) throw new UserError("Ada produk yang tidak ditemukan atau stoknya tidak dilacak");
      const cost = new Map(variants.map((v) => [v.id, v.costPrice]));
      const { number } = await nextDocumentNumber(tx, { tenantId: ctx.tenantId, outletId: from.id, outletCode: from.code, type: "STOCK_TRANSFER", timezone: from.timezone });
      const t = await tx.stockTransfer.create({
        data: {
          tenantId: ctx.tenantId, number, fromOutletId: from.id, toOutletId: to.id, note: input.note ?? null, sentById: ctx.membershipId, idempotencyKey: input.key,
          items: { create: lines.map((l) => ({ variantId: l.variantId, quantitySent: l.quantity, unitCost: cost.get(l.variantId)! })) },
        },
      });
      for (const l of lines) {
        await applyStockMovement(tx, {
          tenantId: ctx.tenantId, outletId: from.id, variantId: l.variantId, delta: money(l.quantity).negated().toFixed(3), type: "TRANSFER_OUT",
          unitCost: cost.get(l.variantId)!.toFixed(2), referenceType: "StockTransfer", referenceId: t.id, note: `Transfer ${number} ke ${to.name}`,
          createdById: ctx.membershipId, allowNegative: false,
        });
      }
      await audit(tx, ctx, "stock.transfer.send", t.id, { number, from: from.code, to: to.code, lines: lines.length });
      return t;
    }, TX_OPTIONS);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      const again = await prisma.stockTransfer.findUnique({ where: { tenantId_idempotencyKey: { tenantId: ctx.tenantId, idempotencyKey: input.key } } });
      if (again) return again;
    }
    throw err;
  }
}

export async function receiveTransfer(ctx: AppContext, input: ReceiveTransferInput) {
  return prisma.$transaction(async (tx) => {
    const t = await lockTransfer(tx, ctx, input.transferId);
    // Received where the goods arrive: the member must be working in the destination outlet.
    if (t.toOutletId !== ctx.activeOutletId || !ctx.outlets.some((o) => o.id === t.toOutletId)) throw new UserError(`Pindah ke outlet ${t.toOutlet.name} untuk menerima transfer ini`);
    if (t.status === "RECEIVED") return t; // double submit
    if (t.status !== "SENT") throw new UserError("Transfer ini sudah dibatalkan");
    const qty = new Map(input.lines.map((l) => [l.itemId, l.quantity]));
    if (t.items.some((i) => !qty.has(i.id)) || input.lines.length !== t.items.length) throw new UserError("Isi jumlah diterima untuk semua barang");
    for (const i of t.items) {
      const got = money(qty.get(i.id)!);
      if (got.greaterThan(i.quantitySent)) throw new UserError("Jumlah diterima tidak boleh melebihi jumlah yang dikirim");
      await tx.stockTransferItem.update({ where: { id: i.id }, data: { quantityReceived: got.toFixed(3) } });
      if (got.isZero()) continue;
      await applyStockMovement(tx, {
        tenantId: ctx.tenantId, outletId: t.toOutletId, variantId: i.variantId, delta: got.toFixed(3), type: "TRANSFER_IN",
        unitCost: i.unitCost.toFixed(2), referenceType: "StockTransfer", referenceId: t.id, note: `Transfer ${t.number} dari ${t.fromOutlet.name}`,
        createdById: ctx.membershipId,
      });
    }
    const short = t.items.filter((i) => money(qty.get(i.id)!).lessThan(i.quantitySent)).length;
    const done = await tx.stockTransfer.update({
      where: { id: t.id },
      data: { status: "RECEIVED", receivedAt: new Date(), receivedById: ctx.membershipId, receiveNote: input.note ?? null },
    });
    await audit(tx, ctx, "stock.transfer.receive", t.id, { number: t.number, shortItems: short });
    return done;
  }, TX_OPTIONS);
}

export async function cancelTransfer(ctx: AppContext, id: string) {
  return prisma.$transaction(async (tx) => {
    const t = await lockTransfer(tx, ctx, id);
    if (t.fromOutletId !== ctx.activeOutletId || !ctx.outlets.some((o) => o.id === t.fromOutletId)) throw new UserError("Hanya outlet pengirim yang bisa membatalkan transfer");
    if (t.status === "CANCELLED") return t;
    if (t.status !== "SENT") throw new UserError("Transfer yang sudah diterima tidak bisa dibatalkan");
    for (const i of t.items) {
      await applyStockMovement(tx, {
        tenantId: ctx.tenantId, outletId: t.fromOutletId, variantId: i.variantId, delta: i.quantitySent.toFixed(3), type: "TRANSFER_IN",
        unitCost: i.unitCost.toFixed(2), referenceType: "StockTransfer", referenceId: t.id, note: `Pembatalan transfer ${t.number}`,
        createdById: ctx.membershipId,
      });
    }
    const done = await tx.stockTransfer.update({ where: { id: t.id }, data: { status: "CANCELLED", cancelledAt: new Date(), cancelledById: ctx.membershipId } });
    await audit(tx, ctx, "stock.transfer.cancel", t.id, { number: t.number });
    return done;
  }, TX_OPTIONS);
}
