/** Void and refund (TRX-04, TRX-05, TRX-06). Completed sales are never edited, only reversed. */
import { prisma } from "@/lib/db";
import { UserError } from "@/lib/errors";
import type { AppContext } from "@/lib/session";
import { money, round, sum } from "@/lib/money";
import { nextDocumentNumber } from "@/lib/sequence";
import { businessDate } from "@/lib/time";
import { Prisma } from "@/generated/prisma/client";
import { TX_OPTIONS } from "@/modules/tenancy/service";
import { applyStockMovement } from "@/modules/inventory/service";
import { findOpenShift } from "@/modules/shifts/service";
import { loyaltyConfig, reverseRefundPoints, reverseSalePoints } from "@/modules/loyalty/service";
import type { RefundInput } from "./schemas";

type Tx = Prisma.TransactionClient;

async function lockSale(tx: Tx, ctx: AppContext, saleId: string) {
  const [row] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Sale" WHERE id = ${saleId} AND "tenantId" = ${ctx.tenantId} FOR UPDATE`;
  if (!row) throw new UserError("Transaksi tidak ditemukan");
  const sale = await tx.sale.findUniqueOrThrow({
    where: { id: row.id },
    include: { items: { include: { variant: { select: { product: { select: { trackStock: true } } } } } }, outlet: true, refunds: { select: { amount: true } }, payments: { select: { idempotencyKey: true } } },
  });
  if (!ctx.outlets.some((o) => o.id === sale.outletId)) throw new UserError("Transaksi tidak ditemukan");
  return sale;
}

/** Void: same business day only, no refunds yet; stock goes back. */
export async function voidSale(ctx: AppContext, input: { saleId: string; reason: string }) {
  return prisma.$transaction(async (tx) => {
    const sale = await lockSale(tx, ctx, input.saleId);
    if (sale.status !== "COMPLETED") throw new UserError(sale.status === "VOIDED" ? "Transaksi sudah dibatalkan" : "Transaksi yang sudah direfund tidak bisa dibatalkan");
    if (businessDate(new Date(), sale.outlet.timezone).getTime() !== sale.businessDate.getTime())
      throw new UserError("Pembatalan hanya untuk transaksi hari ini. Gunakan refund untuk transaksi sebelumnya.");
    if (sale.payments.some((p) => p.idempotencyKey)) throw new UserError("Transaksi ini sudah menerima pelunasan, jadi tidak bisa dibatalkan.");

    await tx.sale.update({ where: { id: sale.id }, data: { status: "VOIDED", voidReason: input.reason, voidedById: ctx.membershipId, voidedAt: new Date() } });
    await reverseSalePoints(tx, ctx, sale);
    const qty = new Map<string, Prisma.Decimal>();
    for (const i of sale.items) if (i.variant.product.trackStock) qty.set(i.variantId, (qty.get(i.variantId) ?? new Prisma.Decimal(0)).add(i.quantity));
    for (const id of [...qty.keys()].sort())
      await applyStockMovement(tx, {
        tenantId: ctx.tenantId, outletId: sale.outletId, variantId: id, delta: qty.get(id)!, type: "SALE_VOID",
        referenceType: "Sale", referenceId: sale.id, note: `Batal ${sale.number}`, createdById: ctx.membershipId, allowNegative: true,
      });
    await tx.auditLog.create({
      data: { tenantId: ctx.tenantId, actorId: ctx.membershipId, actorUserId: ctx.userId, action: "sale.void", entityType: "Sale", entityId: sale.id, after: { number: sale.number, reason: input.reason, total: sale.total.toFixed(2) } },
    });
  }, TX_OPTIONS);
}

/**
 * Refund by line. Each unit is worth its share of what the customer actually paid
 * (after order discount, with tax and service charge, without cash rounding); the last refund
 * that empties the sale returns exactly the remaining amount so totals always reconcile.
 */
export async function refundSale(ctx: AppContext, input: RefundInput) {
  const done = await prisma.refund.findUnique({ where: { tenantId_idempotencyKey: { tenantId: ctx.tenantId, idempotencyKey: input.idempotencyKey } }, select: { id: true, number: true, amount: true } });
  if (done) return done;
  try {
    return await prisma.$transaction(async (tx) => {
      const sale = await lockSale(tx, ctx, input.saleId);
      if (sale.status === "VOIDED" || sale.status === "REFUNDED" || sale.status === "OPEN") throw new UserError("Transaksi ini tidak bisa direfund");
      if (sale.paymentStatus !== "PAID") throw new UserError("Transaksi bayar nanti harus lunas sebelum direfund. Batalkan transaksi jika belum ada pelunasan.");

      const paidBase = money(sale.total).minus(sale.roundingAmount); // what the lines are worth in total
      const subtotal = money(sale.subtotal);
      const lines = input.items.map((r) => {
        const item = sale.items.find((i) => i.id === r.saleItemId);
        if (!item) throw new UserError("Barang tidak ada di transaksi ini");
        const left = money(item.quantity).minus(item.quantityRefunded);
        if (money(r.quantity).greaterThan(left)) throw new UserError(`Jumlah refund ${item.productName} melebihi sisa (${left.toString()})`);
        const lineShare = subtotal.isZero() ? money(0) : paidBase.times(item.lineTotal).dividedBy(subtotal);
        return { item, quantity: r.quantity, amount: round(lineShare.times(r.quantity).dividedBy(item.quantity)) };
      });
      if (new Set(lines.map((l) => l.item.id)).size !== lines.length) throw new UserError("Barang yang sama tidak boleh dipilih dua kali");

      const refundedBefore = sum(sale.refunds.map((r) => r.amount));
      const remainingAfter = sale.items.map((i) => {
        const l = lines.find((x) => x.item.id === i.id);
        return money(i.quantity).minus(i.quantityRefunded).minus(l ? l.quantity : 0);
      });
      const fullyRefunded = remainingAfter.every((q) => q.isZero());
      let amount = sum(lines.map((l) => l.amount));
      const maxLeft = money(sale.total).minus(refundedBefore);
      if (fullyRefunded || amount.greaterThan(maxLeft)) amount = maxLeft;

      const now = new Date();
      const { number, businessDate: day } = await nextDocumentNumber(tx, {
        tenantId: ctx.tenantId, outletId: sale.outletId, outletCode: sale.outlet.code, type: "REFUND", timezone: sale.outlet.timezone, now,
      });
      const shift = input.method === "CASH" ? await findOpenShift(tx, { ...ctx, activeOutletId: sale.outletId }) : null;
      const refund = await tx.refund.create({
        data: {
          tenantId: ctx.tenantId, outletId: sale.outletId, saleId: sale.id, number, idempotencyKey: input.idempotencyKey, businessDate: day,
          reason: input.reason, method: input.method, amount: amount.toFixed(2), restock: input.restock, shiftId: shift?.id ?? null,
          createdById: ctx.membershipId, approvedById: ctx.membershipId,
          items: { create: lines.map((l) => ({ saleItemId: l.item.id, quantity: l.quantity, amount: l.amount.toFixed(2) })) },
        },
        select: { id: true, number: true, amount: true },
      });
      await reverseRefundPoints(tx, ctx, sale, refund, loyaltyConfig(await tx.tenantSetting.findUnique({ where: { tenantId: ctx.tenantId } })));
      for (const l of lines) await tx.saleItem.update({ where: { id: l.item.id }, data: { quantityRefunded: { increment: l.quantity } } });
      await tx.sale.update({ where: { id: sale.id }, data: { status: fullyRefunded ? "REFUNDED" : "PARTIALLY_REFUNDED" } });

      if (input.restock)
        for (const l of [...lines].sort((a, b) => a.item.variantId.localeCompare(b.item.variantId)))
          if (l.item.variant.product.trackStock)
            await applyStockMovement(tx, {
              tenantId: ctx.tenantId, outletId: sale.outletId, variantId: l.item.variantId, delta: l.quantity, type: "REFUND_RESTOCK",
              referenceType: "Refund", referenceId: refund.id, note: `${number} dari ${sale.number}`, createdById: ctx.membershipId, allowNegative: true,
            });

      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId, actorId: ctx.membershipId, actorUserId: ctx.userId, action: "sale.refund", entityType: "Sale", entityId: sale.id,
          after: { refund: number, amount: amount.toFixed(2), method: input.method, restock: input.restock, reason: input.reason, items: lines.map((l) => ({ sku: l.item.sku, quantity: l.quantity })) },
        },
      });
      return refund;
    }, TX_OPTIONS);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002" && JSON.stringify(err.meta ?? {}).includes("idempotencyKey")) {
      const r = await prisma.refund.findUnique({ where: { tenantId_idempotencyKey: { tenantId: ctx.tenantId, idempotencyKey: input.idempotencyKey } }, select: { id: true, number: true, amount: true } });
      if (r) return r;
    }
    throw err;
  }
}
