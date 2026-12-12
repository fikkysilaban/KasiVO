import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { UserError } from "@/lib/errors";
import type { AppContext } from "@/lib/session";
import { money } from "@/lib/money";
import { nextDocumentNumber } from "@/lib/sequence";
import { Prisma } from "@/generated/prisma/client";
import { TX_OPTIONS } from "@/modules/tenancy/service";
import { applyStockMovement } from "@/modules/inventory/service";
import { verifySupervisorPin } from "@/modules/users/pin";
import { findOpenShift } from "@/modules/shifts/service";
import { addPoints, loyaltyConfig, pointsFor } from "@/modules/loyalty/service";
import { claimQrisPayment } from "@/modules/qris/service";
import { calculateSale, settlePayments } from "./calc";
import type { CheckoutInput } from "./schemas";

const SALE_RESULT = { id: true, number: true, receiptToken: true, total: true, changeAmount: true, amountPaid: true, paymentStatus: true, pointsEarned: true, pointsRedeemed: true } as const;

const asUserError = (fn: () => unknown) => {
  try {
    return fn();
  } catch (err) {
    if (err instanceof Error && !(err instanceof UserError)) throw new UserError(err.message);
    throw err;
  }
};

/**
 * Checkout (POS-09, POS-10, POS-11, POS-16). One transaction: prices are read from the database,
 * totals recomputed, stock deducted under row locks, sale + lines + payments + audit written.
 * Retrying with the same idempotency key returns the first sale instead of charging twice.
 */
export async function checkout(ctx: AppContext, input: CheckoutInput) {
  const existing = await prisma.sale.findUnique({ where: { tenantId_idempotencyKey: { tenantId: ctx.tenantId, idempotencyKey: input.idempotencyKey } }, select: SALE_RESULT });
  if (existing) return { ...existing, duplicate: true };

  // Checked outside the sale transaction so failed attempts are recorded even though the sale is not.
  const approver = input.approvalPin ? await verifySupervisorPin(ctx, input.approvalPin, "pos.discount.unlimited") : null;

  const [outlet, settings] = await Promise.all([
    prisma.outlet.findFirstOrThrow({ where: { id: ctx.activeOutletId, tenantId: ctx.tenantId } }),
    prisma.tenantSetting.findUnique({ where: { tenantId: ctx.tenantId } }),
  ]);

  try {
    return await prisma.$transaction(async (tx) => {
      const shift = await findOpenShift(tx, ctx);
      if (!shift) throw new UserError("Buka shift kasir terlebih dahulu");

      if (input.payLater && !ctx.permissions.has("pos.sale.paylater")) throw new UserError("Anda tidak punya izin transaksi bayar nanti");
      const loyalty = loyaltyConfig(settings);
      if (input.customerId) {
        const c = await tx.customer.findFirst({ where: { id: input.customerId, tenantId: ctx.tenantId, deletedAt: null }, select: { id: true, points: true } });
        if (!c) throw new UserError("Pelanggan tidak ditemukan. Pilih ulang pelanggan.");
        if (input.redeemPoints > 0) {
          if (!loyalty.enabled) throw new UserError("Program poin belum aktif");
          if (input.redeemPoints < loyalty.minRedeem) throw new UserError(`Minimal tukar ${loyalty.minRedeem} poin`);
          if (input.redeemPoints > c.points) throw new UserError(`Poin pelanggan tidak cukup. Saldo ${c.points} poin.`);
        }
      }

      const ids = [...new Set(input.items.map((i) => i.variantId))];
      const variants = await tx.productVariant.findMany({
        where: { id: { in: ids }, tenantId: ctx.tenantId, deletedAt: null },
        include: { product: { select: { name: true, status: true, taxable: true, trackStock: true, deletedAt: true } } },
      });
      const byId = new Map(variants.map((v) => [v.id, v]));
      for (const id of ids) {
        const v = byId.get(id);
        if (!v || !v.isActive || v.product.status !== "ACTIVE" || v.product.deletedAt) throw new UserError("Ada produk yang sudah tidak dijual. Hapus dari keranjang lalu coba lagi.");
      }

      // Discounts need permission and respect the cashier limit.
      const hasDiscount = Boolean(input.discount) || input.items.some((i) => i.discount);
      if (hasDiscount && !ctx.permissions.has("pos.discount.apply")) throw new UserError("Anda tidak punya izin memberi diskon");

      const settingsForCalc = {
        taxMode: outlet.taxMode, taxRate: outlet.taxRate, serviceChargeRate: outlet.serviceChargeRate,
        cashRoundingUnit: settings?.cashRoundingUnit ?? 0,
      };
      const cashOnly = input.payments.every((p) => p.method === "CASH");
      const calc = asUserError(() =>
        calculateSale(
          input.items.map((i) => {
            const v = byId.get(i.variantId)!;
            return { quantity: i.quantity, unitPrice: v.sellingPrice, unitCost: v.costPrice, taxable: v.product.taxable, discount: i.discount };
          }),
          input.discount,
          settingsForCalc,
          { cashOnly, pointsDiscount: input.redeemPoints > 0 ? money(input.redeemPoints).times(loyalty.pointValue) : undefined },
        ),
      ) as ReturnType<typeof calculateSale>;
      const maxPct = money(settings?.maxCashierDiscountPct ?? 10);
      const overLimit = hasDiscount && !ctx.permissions.has("pos.discount.unlimited") && calc.discountPercent.greaterThan(maxPct);
      if (overLimit && !approver) throw new UserError(`Diskon melebihi batas ${maxPct.toString()}% untuk peran Anda. Minta PIN supervisor.`);
      const discountApprovedById = overLimit ? approver!.id : null;

      if (input.redeemPoints > 0 && !calc.pointsDiscount.equals(money(input.redeemPoints).times(loyalty.pointValue)))
        throw new UserError("Nilai poin melebihi total belanja. Kurangi jumlah poin yang ditukar.");
      // Points are earned on what the customer pays (after all discounts, incl. points), never on points themselves.
      const pointsEarned = input.customerId && loyalty.enabled ? pointsFor(calc.total, loyalty) : 0;

      // Dynamic QRIS: the payment must be paid, unused, from this outlet, and match its payment line exactly.
      const gwLine = input.payments.find((p) => p.gatewayPaymentId);
      const gwPayment = gwLine ? await claimQrisPayment(tx, ctx, gwLine.gatewayPaymentId!, money(gwLine.amount ?? 0)) : null;
      const payments = gwPayment
        ? input.payments.map((p) => (p === gwLine ? { ...p, reference: `QRIS ${gwPayment.referenceId}` } : p))
        : input.payments;
      const settled = asUserError(() => settlePayments(calc.total, payments, { allowPartial: input.payLater })) as ReturnType<typeof settlePayments>;
      const paidNet = settled.amountPaid.minus(settled.change);
      const paymentStatus = paidNet.greaterThanOrEqualTo(calc.total) ? "PAID" : paidNet.greaterThan(0) ? "PARTIAL" : "UNPAID";
      const now = new Date();
      const { number, businessDate } = await nextDocumentNumber(tx, {
        tenantId: ctx.tenantId, outletId: outlet.id, outletCode: outlet.code, type: "SALE", timezone: outlet.timezone, now,
      });

      const sale = await tx.sale.create({
        data: {
          tenantId: ctx.tenantId, outletId: outlet.id, shiftId: shift.id, cashierId: ctx.membershipId, number,
          customerId: input.customerId ?? null, discountApprovedById,
          idempotencyKey: input.idempotencyKey, status: "COMPLETED", paymentStatus, businessDate,
          subtotal: calc.subtotal.toFixed(2), discountType: input.discount?.type ?? null, discountValue: input.discount?.value ?? null,
          discountAmount: calc.orderDiscountAmount.plus(calc.pointsDiscount).toFixed(2),
          pointsDiscount: calc.pointsDiscount.toFixed(2), pointsRedeemed: input.redeemPoints, pointsEarned,
          taxMode: outlet.taxMode, taxName: outlet.taxMode === "NONE" ? null : outlet.taxName, taxRate: outlet.taxRate,
          taxAmount: calc.taxAmount.toFixed(2), serviceCharge: calc.serviceCharge.toFixed(2), roundingAmount: calc.roundingAmount.toFixed(2),
          total: calc.total.toFixed(2), totalCost: calc.totalCost.toFixed(2),
          amountPaid: settled.amountPaid.toFixed(2), changeAmount: settled.change.toFixed(2),
          note: input.note ?? null, completedAt: now, receiptToken: randomBytes(18).toString("base64url"),
          items: {
            create: input.items.map((i, idx) => {
              const v = byId.get(i.variantId)!;
              const l = calc.lines[idx];
              return {
                variantId: v.id, productName: v.product.name, variantName: v.name, sku: v.sku, quantity: i.quantity,
                unitPrice: v.sellingPrice, unitCost: v.costPrice, discountType: i.discount?.type ?? null, discountValue: i.discount?.value ?? null,
                discountAmount: l.discountAmount.toFixed(2), lineTotal: l.lineTotal.toFixed(2), note: i.note ?? null,
              };
            }),
          },
          payments: {
            create: settled.payments.map((p) => ({
              method: p.method, amount: p.amount.toFixed(2), tendered: p.tendered?.toFixed(2) ?? null, reference: p.reference, paidAt: now, shiftId: shift.id,
            })),
          },
        },
        select: SALE_RESULT,
      });

      if (gwPayment) await tx.gatewayPayment.update({ where: { id: gwPayment.id }, data: { saleId: sale.id } });

      // Stock: one movement per variant, locked in a stable order.
      const qtyByVariant = new Map<string, Prisma.Decimal>();
      for (const i of input.items) qtyByVariant.set(i.variantId, (qtyByVariant.get(i.variantId) ?? new Prisma.Decimal(0)).add(i.quantity));
      for (const id of [...qtyByVariant.keys()].sort()) {
        if (!byId.get(id)!.product.trackStock) continue;
        await applyStockMovement(tx, {
          tenantId: ctx.tenantId, outletId: outlet.id, variantId: id, delta: qtyByVariant.get(id)!.negated(), type: "SALE",
          referenceType: "Sale", referenceId: sale.id, note: number, createdById: ctx.membershipId,
        });
      }

      if (input.customerId && input.redeemPoints > 0)
        await addPoints(tx, ctx, { customerId: input.customerId, type: "REDEEM", points: -input.redeemPoints, saleId: sale.id, note: number });
      if (input.customerId && pointsEarned > 0)
        await addPoints(tx, ctx, { customerId: input.customerId, type: "EARN", points: pointsEarned, saleId: sale.id, note: number });

      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId, actorId: ctx.membershipId, actorUserId: ctx.userId, action: "sale.create", entityType: "Sale", entityId: sale.id,
          after: { number, total: calc.total.toFixed(2), items: input.items.length, payments: settled.payments.map((p) => p.method), ...(paymentStatus !== "PAID" ? { paymentStatus, due: calc.total.minus(paidNet).toFixed(2) } : {}),
            ...(input.redeemPoints ? { pointsRedeemed: input.redeemPoints, pointsDiscount: calc.pointsDiscount.toFixed(2) } : {}),
            ...(discountApprovedById ? { discountPercent: calc.discountPercent.toFixed(2), discountApprovedBy: approver!.name } : {}) },
        },
      });
      return { ...sale, duplicate: false };
    }, TX_OPTIONS);
  } catch (err) {
    // A concurrent retry with the same key won the race: return its sale.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002" && JSON.stringify(err.meta ?? {}).includes("idempotencyKey")) {
      const s = await prisma.sale.findUnique({ where: { tenantId_idempotencyKey: { tenantId: ctx.tenantId, idempotencyKey: input.idempotencyKey } }, select: SALE_RESULT });
      if (s) return { ...s, duplicate: true };
    }
    throw err;
  }
}
