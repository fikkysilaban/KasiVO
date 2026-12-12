/**
 * Loyalty points (Phase 4). Customers earn floor(amount paid without points / earnPer) points per sale and can
 * redeem points as a payment (1 point = pointValue rupiah). Every change writes a LoyaltyEntry with the new balance,
 * under a row lock on the customer.
 */
import { prisma } from "@/lib/db";
import { UserError } from "@/lib/errors";
import type { AppContext } from "@/lib/session";
import { money } from "@/lib/money";
import { Prisma, type LoyaltyEntryType } from "@/generated/prisma/client";
import { TX_OPTIONS } from "@/modules/tenancy/service";
import type { AdjustPointsInput, LoyaltySettingsInput } from "./schemas";

type Tx = Prisma.TransactionClient;
export type LoyaltyConfig = { enabled: boolean; earnPer: Prisma.Decimal; pointValue: Prisma.Decimal; minRedeem: number };

export function loyaltyConfig(s: { loyaltyEnabled: boolean; loyaltyEarnPer: Prisma.Decimal; loyaltyPointValue: Prisma.Decimal; loyaltyMinRedeem: number } | null | undefined): LoyaltyConfig {
  return {
    enabled: Boolean(s?.loyaltyEnabled),
    earnPer: s?.loyaltyEarnPer ?? new Prisma.Decimal(10000),
    pointValue: s?.loyaltyPointValue ?? new Prisma.Decimal(100),
    minRedeem: s?.loyaltyMinRedeem ?? 10,
  };
}

export async function getLoyaltyConfig(tenantId: string) {
  return loyaltyConfig(await prisma.tenantSetting.findUnique({ where: { tenantId } }));
}

export const pointsFor = (amount: Prisma.Decimal | string | number, cfg: LoyaltyConfig) =>
  money(amount).isNegative() ? 0 : money(amount).dividedBy(cfg.earnPer).floor().toNumber();

/** Adds a signed change to the customer's balance (locked) and records it. Returns the applied change. */
export async function addPoints(tx: Tx, ctx: AppContext, p: { customerId: string; type: LoyaltyEntryType; points: number; saleId?: string; refundId?: string; note?: string; clampAtZero?: boolean }) {
  const [row] = await tx.$queryRaw<{ points: number }[]>`SELECT points FROM "Customer" WHERE id = ${p.customerId} AND "tenantId" = ${ctx.tenantId} FOR UPDATE`;
  if (!row) throw new UserError("Pelanggan tidak ditemukan");
  let change = p.points;
  if (row.points + change < 0) {
    if (!p.clampAtZero) throw new UserError(`Poin pelanggan tidak cukup. Saldo ${row.points} poin.`);
    change = -row.points; // points already spent elsewhere cannot be taken back below zero
  }
  if (change === 0) return 0;
  const balanceAfter = row.points + change;
  await tx.customer.update({ where: { id: p.customerId }, data: { points: balanceAfter } });
  await tx.loyaltyEntry.create({
    data: { tenantId: ctx.tenantId, customerId: p.customerId, type: p.type, points: change, balanceAfter, saleId: p.saleId ?? null, refundId: p.refundId ?? null, note: p.note ?? null, createdById: ctx.membershipId },
  });
  return change;
}

/** Void: give back redeemed points and take back earned points. */
export async function reverseSalePoints(tx: Tx, ctx: AppContext, sale: { id: string; number: string; customerId: string | null; pointsEarned: number; pointsRedeemed: number }) {
  if (!sale.customerId) return;
  if (sale.pointsRedeemed) await addPoints(tx, ctx, { customerId: sale.customerId, type: "VOID_REVERSAL", points: sale.pointsRedeemed, saleId: sale.id, note: `Batal ${sale.number}: poin dikembalikan` });
  if (sale.pointsEarned) await addPoints(tx, ctx, { customerId: sale.customerId, type: "VOID_REVERSAL", points: -sale.pointsEarned, saleId: sale.id, note: `Batal ${sale.number}: poin ditarik`, clampAtZero: true });
}

/** Refund: take back the points earned on the refunded money, never more than the sale earned in total. */
export async function reverseRefundPoints(tx: Tx, ctx: AppContext, sale: { id: string; number: string; customerId: string | null; pointsEarned: number }, refund: { id: string; number: string; amount: Prisma.Decimal | string | number }, cfg: LoyaltyConfig) {
  if (!sale.customerId || !sale.pointsEarned) return 0;
  const already = await tx.loyaltyEntry.aggregate({ where: { saleId: sale.id, type: "REFUND_REVERSAL" }, _sum: { points: true } });
  const left = sale.pointsEarned + (already._sum.points ?? 0);
  const take = Math.min(left, pointsFor(refund.amount, cfg));
  if (take <= 0) return 0;
  return addPoints(tx, ctx, { customerId: sale.customerId, type: "REFUND_REVERSAL", points: -take, saleId: sale.id, refundId: refund.id, note: `${refund.number} dari ${sale.number}`, clampAtZero: true });
}

export async function adjustPoints(ctx: AppContext, input: AdjustPointsInput) {
  return prisma.$transaction(async (tx) => {
    const c = await tx.customer.findFirst({ where: { id: input.customerId, tenantId: ctx.tenantId, deletedAt: null }, select: { id: true, name: true } });
    if (!c) throw new UserError("Pelanggan tidak ditemukan");
    const applied = await addPoints(tx, ctx, { customerId: c.id, type: "ADJUST", points: input.points, note: input.note });
    await tx.auditLog.create({
      data: { tenantId: ctx.tenantId, actorId: ctx.membershipId, actorUserId: ctx.userId, action: "loyalty.adjust", entityType: "Customer", entityId: c.id, after: { points: applied, note: input.note } },
    });
    return applied;
  }, TX_OPTIONS);
}

export async function saveLoyaltySettings(ctx: AppContext, input: LoyaltySettingsInput) {
  return prisma.$transaction(async (tx) => {
    const before = await tx.tenantSetting.findUnique({ where: { tenantId: ctx.tenantId } });
    const data = { loyaltyEnabled: input.loyaltyEnabled, loyaltyEarnPer: input.loyaltyEarnPer, loyaltyPointValue: input.loyaltyPointValue, loyaltyMinRedeem: input.loyaltyMinRedeem };
    await tx.tenantSetting.upsert({ where: { tenantId: ctx.tenantId }, create: { tenantId: ctx.tenantId, ...data }, update: data });
    await tx.auditLog.create({
      data: {
        tenantId: ctx.tenantId, actorId: ctx.membershipId, actorUserId: ctx.userId, action: "loyalty.settings.update", entityType: "TenantSetting",
        before: before ? { enabled: before.loyaltyEnabled, earnPer: before.loyaltyEarnPer.toFixed(2), pointValue: before.loyaltyPointValue.toFixed(2), minRedeem: before.loyaltyMinRedeem } : undefined,
        after: { enabled: input.loyaltyEnabled, earnPer: input.loyaltyEarnPer, pointValue: input.loyaltyPointValue, minRedeem: input.loyaltyMinRedeem },
      },
    });
  }, TX_OPTIONS);
}
