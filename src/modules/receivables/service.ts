/** Piutang: settle pay-later (kasbon) sales. Money in a sale is only ever added through here or checkout. */
import "server-only";
import { prisma } from "@/lib/db";
import { UserError } from "@/lib/errors";
import type { AppContext } from "@/lib/session";
import { money } from "@/lib/money";
import { TX_OPTIONS } from "@/modules/tenancy/service";
import { findOpenShift } from "@/modules/shifts/service";
import type { SalePaymentInput } from "@/modules/sales/schemas";
import { PAYMENT_METHODS } from "@/modules/sales/schemas";
import type { Prisma } from "@/generated/prisma/client";

/** Outstanding amount of a sale: total minus what was actually kept (payments net of change). */
export function saleDue(s: { total: Prisma.Decimal | string; amountPaid: Prisma.Decimal | string; changeAmount: Prisma.Decimal | string }) {
  return money(s.total).minus(money(s.amountPaid).minus(s.changeAmount));
}

export async function recordSalePayment(ctx: AppContext, input: SalePaymentInput) {
  const existing = await prisma.salePayment.findUnique({
    where: { saleId_idempotencyKey: { saleId: input.saleId, idempotencyKey: input.idempotencyKey } },
    select: { id: true, amount: true, sale: { select: { tenantId: true } } },
  });
  if (existing && existing.sale.tenantId === ctx.tenantId) return { id: existing.id, amount: existing.amount.toFixed(2), duplicate: true };

  try {
    return await prisma.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Sale" WHERE id = ${input.saleId} AND "tenantId" = ${ctx.tenantId} FOR UPDATE`;
      if (!row) throw new UserError("Transaksi tidak ditemukan");
      const sale = await tx.sale.findUniqueOrThrow({ where: { id: row.id } });
      if (!ctx.outlets.some((o) => o.id === sale.outletId)) throw new UserError("Transaksi tidak ditemukan");
      if (sale.status !== "COMPLETED" && sale.status !== "PARTIALLY_REFUNDED") throw new UserError("Transaksi ini tidak bisa menerima pembayaran");
      if (sale.paymentStatus === "PAID") throw new UserError("Transaksi ini sudah lunas");

      const due = saleDue(sale);
      const amount = money(input.amount);
      if (!amount.greaterThan(0)) throw new UserError("Nominal pembayaran harus lebih dari 0");
      if (amount.greaterThan(due)) throw new UserError(`Nominal melebihi sisa tagihan (${due.toFixed(0)})`);

      const shift = await findOpenShift(tx, ctx);
      if (input.method === "CASH" && !shift) throw new UserError("Buka shift kasir terlebih dahulu untuk menerima pembayaran tunai");

      const payment = await tx.salePayment.create({
        data: {
          saleId: sale.id, method: input.method, amount: amount.toFixed(2), tendered: input.method === "CASH" ? amount.toFixed(2) : null,
          reference: input.reference ?? null, note: input.note ?? null, idempotencyKey: input.idempotencyKey,
          shiftId: shift?.id ?? null, receivedById: ctx.membershipId,
        },
      });
      const left = due.minus(amount);
      await tx.sale.update({
        where: { id: sale.id },
        data: { amountPaid: money(sale.amountPaid).plus(amount).toFixed(2), paymentStatus: left.isZero() ? "PAID" : "PARTIAL" },
      });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId, actorId: ctx.membershipId, actorUserId: ctx.userId, action: "sale.payment", entityType: "Sale", entityId: sale.id,
          after: { number: sale.number, method: PAYMENT_METHODS[input.method], amount: amount.toFixed(2), remaining: left.toFixed(2) },
        },
      });
      return { id: payment.id, amount: amount.toFixed(2), remaining: left.toFixed(2), duplicate: false };
    }, TX_OPTIONS);
  } catch (err) {
    // Two clicks with the same key: the loser hits the unique index; return the winner.
    if ((err as { code?: string }).code === "P2002") {
      const p = await prisma.salePayment.findUnique({ where: { saleId_idempotencyKey: { saleId: input.saleId, idempotencyKey: input.idempotencyKey } } });
      if (p) return { id: p.id, amount: p.amount.toFixed(2), duplicate: true };
    }
    throw err;
  }
}
