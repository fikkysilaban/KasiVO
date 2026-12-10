import { prisma } from "@/lib/db";
import { UserError } from "@/lib/errors";
import type { AppContext } from "@/lib/session";
import { money } from "@/lib/money";
import { nextDocumentNumber } from "@/lib/sequence";
import { Prisma, type MovementType, type StockOutReason } from "@/generated/prisma/client";
import { TX_OPTIONS } from "@/modules/tenancy/service";
import type { OpnameInput, StockInInput, StockOutInput } from "./schemas";

type Tx = Prisma.TransactionClient;

export type MovementInput = {
  tenantId: string;
  outletId: string;
  variantId: string;
  /** Positive for stock in, negative for stock out. */
  delta: Prisma.Decimal | string;
  type: MovementType;
  reason?: StockOutReason;
  unitCost?: string | null;
  referenceType?: string;
  referenceId?: string;
  note?: string | null;
  createdById?: string | null;
  /** Overrides the product setting (e.g. stock count corrections may go to any value ≥ 0). */
  allowNegative?: boolean;
};

/**
 * The only way stock changes (INV-01). Locks the outlet's StockLevel row (SELECT … FOR UPDATE),
 * writes the new balance and an immutable StockMovement with before/after quantities.
 * Must run inside a transaction. Callers that touch several variants should lock them in a
 * stable order (sorted variantId) to avoid deadlocks.
 */
export async function applyStockMovement(tx: Tx, m: MovementInput) {
  const variant = await tx.productVariant.findFirst({
    where: { id: m.variantId, tenantId: m.tenantId, deletedAt: null },
    select: { id: true, sku: true, name: true, product: { select: { name: true, trackStock: true, allowNegativeStock: true } } },
  });
  if (!variant) throw new UserError("Produk tidak ditemukan");
  if (!variant.product.trackStock) throw new UserError(`Stok ${variant.product.name} tidak dilacak`);

  // Make sure the row exists, then lock it.
  await tx.stockLevel.upsert({
    where: { outletId_variantId: { outletId: m.outletId, variantId: m.variantId } },
    create: { tenantId: m.tenantId, outletId: m.outletId, variantId: m.variantId, quantity: 0 },
    update: {},
  });
  const [level] = await tx.$queryRaw<{ id: string; quantity: Prisma.Decimal }[]>`
    SELECT id, quantity FROM "StockLevel" WHERE "outletId" = ${m.outletId} AND "variantId" = ${m.variantId} FOR UPDATE`;

  const before = new Prisma.Decimal(level.quantity);
  const delta = new Prisma.Decimal(m.delta);
  const after = before.add(delta);
  const allowNegative = m.allowNegative ?? variant.product.allowNegativeStock;
  if (after.isNegative() && !allowNegative) {
    const label = variant.name ? `${variant.product.name} (${variant.name})` : variant.product.name;
    throw new UserError(`Stok ${label} tidak cukup. Tersedia ${before.toString()}, dibutuhkan ${delta.abs().toString()}`);
  }

  await tx.stockLevel.update({ where: { id: level.id }, data: { quantity: after } });
  return tx.stockMovement.create({
    data: {
      tenantId: m.tenantId, outletId: m.outletId, variantId: m.variantId, type: m.type, reason: m.reason ?? null,
      quantityDelta: delta, quantityBefore: before, quantityAfter: after, unitCost: m.unitCost ?? null,
      referenceType: m.referenceType ?? null, referenceId: m.referenceId ?? null, note: m.note ?? null, createdById: m.createdById ?? null,
    },
  });
}

/**
 * Weighted average cost (SRS INV-05): new = (onHand × oldCost + qty × unitCost) / (onHand + qty).
 * On-hand is the positive stock across all outlets, because cost price is per variant, not per outlet.
 */
export async function updateAverageCost(tx: Tx, ctx: AppContext, variantId: string, qty: string, unitCost: string) {
  const [v] = await tx.$queryRaw<{ costPrice: Prisma.Decimal }[]>`SELECT "costPrice" FROM "ProductVariant" WHERE id = ${variantId} FOR UPDATE`;
  const agg = await tx.stockLevel.aggregate({ where: { variantId, quantity: { gt: 0 } }, _sum: { quantity: true } });
  // The stock-in movement is already applied, so subtract it to get the stock before this receipt.
  const onHandBefore = money(agg._sum.quantity ?? 0).minus(qty);
  const base = onHandBefore.isNegative() ? money(0) : onHandBefore;
  const oldCost = money(v.costPrice);
  const total = base.plus(qty);
  const newCost = total.isZero() ? money(unitCost) : base.times(oldCost).plus(money(qty).times(unitCost)).dividedBy(total).toDecimalPlaces(2);
  if (newCost.equals(oldCost)) return null;
  await tx.productVariant.update({ where: { id: variantId }, data: { costPrice: newCost.toFixed(2) } });
  await tx.priceHistory.create({
    data: { tenantId: ctx.tenantId, variantId, changedById: ctx.membershipId, oldCostPrice: oldCost.toFixed(2), newCostPrice: newCost.toFixed(2) },
  });
  return { from: oldCost.toFixed(2), to: newCost.toFixed(2) };
}

function audit(tx: Tx, ctx: AppContext, action: string, entityType: string, entityId: string | null, after: unknown) {
  return tx.auditLog.create({
    data: { tenantId: ctx.tenantId, actorId: ctx.membershipId, actorUserId: ctx.userId, action, entityType, entityId, after: after as object },
  });
}

const byVariant = <T extends { variantId: string }>(lines: T[]) => [...lines].sort((a, b) => a.variantId.localeCompare(b.variantId));

export async function stockIn(ctx: AppContext, input: StockInInput) {
  const canCost = ctx.permissions.has("product.cost.view");
  return prisma.$transaction(async (tx) => {
    const costChanges: unknown[] = [];
    const movements: string[] = [];
    for (const line of byVariant(input.lines)) {
      const unitCost = canCost ? line.unitCost : undefined;
      const mv = await applyStockMovement(tx, {
        tenantId: ctx.tenantId, outletId: ctx.activeOutletId, variantId: line.variantId, delta: line.quantity, type: "STOCK_IN",
        unitCost, note: input.note, createdById: ctx.membershipId,
      });
      movements.push(mv.id);
      if (unitCost) {
        const change = await updateAverageCost(tx, ctx, line.variantId, line.quantity, unitCost);
        if (change) costChanges.push({ variantId: line.variantId, ...change });
      }
    }
    await audit(tx, ctx, "stock.in", "StockMovement", movements[0], { outletId: ctx.activeOutletId, lines: input.lines, note: input.note, costChanges });
    return movements.length;
  }, TX_OPTIONS);
}

export async function stockOut(ctx: AppContext, input: StockOutInput) {
  return prisma.$transaction(async (tx) => {
    const movements: string[] = [];
    for (const line of byVariant(input.lines)) {
      const mv = await applyStockMovement(tx, {
        tenantId: ctx.tenantId, outletId: ctx.activeOutletId, variantId: line.variantId, delta: `-${line.quantity}`, type: "STOCK_OUT",
        reason: input.reason, note: input.note, createdById: ctx.membershipId,
      });
      movements.push(mv.id);
    }
    await audit(tx, ctx, "stock.out", "StockMovement", movements[0], { outletId: ctx.activeOutletId, reason: input.reason, lines: input.lines, note: input.note });
    return movements.length;
  }, TX_OPTIONS);
}

/**
 * Stock count (stok opname, INV-04). System quantity is read under lock at posting time,
 * so sales made while counting are not lost; difference = counted − system.
 */
export async function postStockOpname(ctx: AppContext, input: OpnameInput) {
  const outlet = await prisma.outlet.findFirstOrThrow({ where: { id: ctx.activeOutletId, tenantId: ctx.tenantId }, select: { code: true, timezone: true } });
  return prisma.$transaction(async (tx) => {
    const { number } = await nextDocumentNumber(tx, {
      tenantId: ctx.tenantId, outletId: ctx.activeOutletId, outletCode: outlet.code, type: "STOCK_ADJUSTMENT", timezone: outlet.timezone,
    });
    const adj = await tx.stockAdjustment.create({
      data: { tenantId: ctx.tenantId, outletId: ctx.activeOutletId, number, status: "POSTED", note: input.note ?? null, createdById: ctx.membershipId, postedAt: new Date() },
    });
    let changed = 0;
    for (const line of byVariant(input.lines)) {
      // Lock first (delta 0 would write a useless movement), so read through a no-op upsert + lock.
      await tx.stockLevel.upsert({
        where: { outletId_variantId: { outletId: ctx.activeOutletId, variantId: line.variantId } },
        create: { tenantId: ctx.tenantId, outletId: ctx.activeOutletId, variantId: line.variantId, quantity: 0 },
        update: {},
      });
      const [level] = await tx.$queryRaw<{ quantity: Prisma.Decimal }[]>`
        SELECT quantity FROM "StockLevel" WHERE "outletId" = ${ctx.activeOutletId} AND "variantId" = ${line.variantId} FOR UPDATE`;
      const system = new Prisma.Decimal(level.quantity);
      const counted = new Prisma.Decimal(line.countedQuantity);
      const diff = counted.minus(system);
      await tx.stockAdjustmentItem.create({
        data: { adjustmentId: adj.id, variantId: line.variantId, systemQuantity: system, countedQuantity: counted, difference: diff },
      });
      if (!diff.isZero()) {
        await applyStockMovement(tx, {
          tenantId: ctx.tenantId, outletId: ctx.activeOutletId, variantId: line.variantId, delta: diff, type: "ADJUSTMENT",
          referenceType: "StockAdjustment", referenceId: adj.id, note: `Stok opname ${number}`, createdById: ctx.membershipId, allowNegative: true,
        });
        changed++;
      }
    }
    await audit(tx, ctx, "stock.adjustment.post", "StockAdjustment", adj.id, { number, items: input.lines.length, changed });
    return { id: adj.id, number, changed };
  }, TX_OPTIONS);
}
