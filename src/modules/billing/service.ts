import "server-only";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { UserError } from "@/lib/errors";
import { money } from "@/lib/money";
import { compactDate } from "@/lib/time";
import type { AppContext } from "@/lib/session";
import type { Prisma } from "@/generated/prisma/client";
import { TX_OPTIONS } from "@/modules/tenancy/service";
import { nextPeriod } from "./access";
export { startTrial } from "./trial";
import { LIMIT_LABELS, PLANS, getPlan, priceFor, type BillingMonths, type LimitKind, type PlanKey } from "./plans";
import type { BillingProvider, RemoteInvoice } from "./provider";

type Tx = Prisma.TransactionClient;
/** How long a payment link stays open. */
const INVOICE_TTL_SECONDS = 24 * 60 * 60;

/** Current usage counted the same way the limits are enforced. Archived/inactive records never count. */
export async function countUsage(db: Tx | typeof prisma, tenantId: string): Promise<Record<LimitKind, number>> {
  const [outlets, users, products] = await Promise.all([
    db.outlet.count({ where: { tenantId, deletedAt: null, isActive: true } }),
    db.membership.count({ where: { tenantId, isActive: true } }),
    db.product.count({ where: { tenantId, deletedAt: null, status: { not: "ARCHIVED" } } }),
  ]);
  return { outlets, users, products };
}

/**
 * Blocks creating or re-activating records beyond the plan limit.
 * Locks the subscription row so two admins cannot both take the last slot.
 * Existing data over the limit (after a downgrade) is never touched.
 */
export async function assertWithinLimit(tx: Tx, tenantId: string, kind: LimitKind, adding = 1) {
  const rows = await tx.$queryRaw<{ planKey: string }[]>`SELECT "planKey" FROM "Subscription" WHERE "tenantId" = ${tenantId} FOR UPDATE`;
  const plan = getPlan(rows[0]?.planKey ?? "basic");
  const limit = plan.limits[kind];
  if (limit === null) return;
  const used = (await countUsage(tx, tenantId))[kind];
  if (used + adding > limit) {
    throw new UserError(
      `Paket ${plan.name} maksimal ${limit.toLocaleString("id-ID")} ${LIMIT_LABELS[kind]} aktif (sekarang ${used.toLocaleString("id-ID")}). ` +
        "Upgrade paket di menu Langganan.",
    );
  }
}

/** Reasons a business cannot move to a plan: current active usage above its limits. */
export function overLimits(usage: Record<LimitKind, number>, planKey: PlanKey) {
  const plan = PLANS[planKey];
  return (Object.keys(usage) as LimitKind[])
    .filter((k) => plan.limits[k] !== null && usage[k] > plan.limits[k]!)
    .map((k) => `${usage[k]} ${LIMIT_LABELS[k]} aktif (maks ${plan.limits[k]})`);
}

function invoiceNumber(now: Date) {
  return `KV-${compactDate(now)}-${randomBytes(3).toString("hex").toUpperCase()}`;
}

/**
 * Creates a subscription invoice and a payment link at the gateway.
 * The amount comes from the server-side plan table only.
 * An open invoice for the same plan and period is reused instead of creating a second link.
 */
export async function createInvoice(
  ctx: AppContext,
  input: { planKey: PlanKey; months: BillingMonths },
  provider: BillingProvider | null,
  appUrl: string,
) {
  if (!provider) throw new UserError("Pembayaran online belum diaktifkan oleh KasiVO. Silakan coba lagi nanti.");
  const usage = await countUsage(prisma, ctx.tenantId);
  const blocked = overLimits(usage, input.planKey);
  if (blocked.length)
    throw new UserError(`Paket ${PLANS[input.planKey].name} tidak cukup: ${blocked.join(", ")}. Nonaktifkan dulu yang tidak dipakai atau pilih paket lebih besar.`);

  const now = new Date();
  const open = await prisma.billingInvoice.findFirst({
    where: { tenantId: ctx.tenantId, status: "PENDING", planKey: input.planKey, months: input.months, provider: provider.key, expiresAt: { gt: new Date(now.getTime() + 10 * 60_000) } },
    orderBy: { createdAt: "desc" },
  });
  if (open?.paymentUrl) return open;

  const amount = priceFor(input.planKey, input.months);
  const invoice = await prisma.billingInvoice.create({
    data: {
      tenantId: ctx.tenantId, number: invoiceNumber(now), planKey: input.planKey, months: input.months,
      amount: money(amount).toFixed(2), provider: provider.key, expiresAt: new Date(now.getTime() + INVOICE_TTL_SECONDS * 1000),
      createdById: ctx.membershipId,
    },
  });
  try {
    const back = `${appUrl.replace(/\/$/, "")}/settings/billing?invoice=${invoice.id}`;
    const link = await provider.createCheckout({
      invoiceNumber: invoice.number,
      amount,
      description: `Langganan KasiVO ${PLANS[input.planKey].name} ${input.months === 12 ? "1 tahun" : "1 bulan"} (${ctx.tenantName})`,
      payerEmail: ctx.email,
      expiresInSeconds: INVOICE_TTL_SECONDS,
      successUrl: back,
      failureUrl: back,
    });
    const saved = await prisma.billingInvoice.update({
      where: { id: invoice.id },
      data: { providerRef: link.ref, paymentUrl: link.url, expiresAt: link.expiresAt },
    });
    await writeAudit(prisma, {
      tenantId: ctx.tenantId, actorId: ctx.membershipId, actorUserId: ctx.userId, action: "billing.invoice.create",
      entityType: "BillingInvoice", entityId: invoice.id, after: { number: invoice.number, plan: input.planKey, months: input.months, amount: String(amount) },
    });
    return saved;
  } catch (err) {
    // Never leave an invoice without a payment link looking payable.
    await prisma.billingInvoice.update({ where: { id: invoice.id }, data: { status: "CANCELLED" } });
    console.error("[billing] createCheckout failed", err);
    throw new UserError("Gagal membuat tautan pembayaran. Silakan coba lagi beberapa saat lagi.");
  }
}

export async function cancelInvoice(ctx: AppContext, invoiceId: string) {
  const inv = await prisma.billingInvoice.findFirst({ where: { id: invoiceId, tenantId: ctx.tenantId } });
  if (!inv) throw new UserError("Tagihan tidak ditemukan");
  if (inv.status !== "PENDING") throw new UserError("Hanya tagihan yang belum dibayar yang bisa dibatalkan");
  // Conditional update: a payment that lands at the same moment wins.
  const res = await prisma.billingInvoice.updateMany({ where: { id: inv.id, status: "PENDING" }, data: { status: "CANCELLED" } });
  if (!res.count) throw new UserError("Tagihan sudah diproses");
  await writeAudit(prisma, {
    tenantId: ctx.tenantId, actorId: ctx.membershipId, actorUserId: ctx.userId, action: "billing.invoice.cancel",
    entityType: "BillingInvoice", entityId: inv.id, before: { number: inv.number, status: inv.status },
  });
}

/**
 * Applies a gateway's view of an invoice. Idempotent: replays of the same webhook change nothing.
 * A payment for a cancelled or expired invoice still activates the plan, because the money was received.
 */
export async function applyRemoteInvoice(providerKey: string, remote: RemoteInvoice, now = new Date()) {
  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "BillingInvoice" WHERE "provider" = ${providerKey} AND "providerRef" = ${remote.ref} FOR UPDATE`;
    if (!rows[0]) return { result: "unknown" as const };
    const inv = await tx.billingInvoice.findUniqueOrThrow({ where: { id: rows[0].id } });
    if (inv.status === "PAID") return { result: "already-paid" as const, invoiceId: inv.id };

    if (remote.status === "EXPIRED") {
      if (inv.status === "PENDING") await tx.billingInvoice.update({ where: { id: inv.id }, data: { status: "EXPIRED" } });
      return { result: "expired" as const, invoiceId: inv.id };
    }
    if (remote.status !== "PAID") return { result: "pending" as const, invoiceId: inv.id };
    if (money(remote.amount).lt(inv.amount)) {
      console.error(`[billing] underpaid invoice ${inv.number}: got ${remote.amount}, expected ${inv.amount.toFixed(2)}`);
      return { result: "underpaid" as const, invoiceId: inv.id };
    }

    await tx.$queryRaw`SELECT "id" FROM "Subscription" WHERE "tenantId" = ${inv.tenantId} FOR UPDATE`;
    const sub = await tx.subscription.findUnique({ where: { tenantId: inv.tenantId } });
    const period = nextPeriod(sub, inv.planKey, inv.months, now);
    const data = {
      planKey: inv.planKey,
      status: "ACTIVE" as const,
      currentPeriodEnd: period.end,
      ...(period.renewing ? {} : { currentPeriodStart: period.start }),
    };
    await tx.subscription.upsert({
      where: { tenantId: inv.tenantId },
      create: { tenantId: inv.tenantId, currentPeriodStart: period.start, ...data },
      update: data,
    });
    await tx.billingInvoice.update({
      where: { id: inv.id },
      data: { status: "PAID", paidAt: remote.paidAt ?? now, periodStart: period.start, periodEnd: period.end },
    });
    await writeAudit(tx, {
      tenantId: inv.tenantId, action: "billing.invoice.paid", entityType: "BillingInvoice", entityId: inv.id,
      before: sub ? { plan: sub.planKey, status: sub.status, periodEnd: sub.currentPeriodEnd.toISOString() } : undefined,
      after: { number: inv.number, plan: inv.planKey, months: inv.months, amount: inv.amount.toFixed(2), periodEnd: period.end.toISOString(), creditDays: period.creditDays },
    });
    return { result: "paid" as const, invoiceId: inv.id };
  }, TX_OPTIONS);
}

/** Re-checks one invoice with the gateway (used by the webhook and the "Cek status" button). */
export async function syncInvoice(provider: BillingProvider, ref: string) {
  const remote = await provider.fetchInvoice(ref);
  return applyRemoteInvoice(provider.key, remote);
}
