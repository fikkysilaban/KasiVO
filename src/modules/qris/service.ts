import "server-only";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { UserError } from "@/lib/errors";
import { money } from "@/lib/money";
import { open, seal } from "@/lib/secret-box";
import type { AppContext } from "@/lib/session";
import type { GatewayPayment, Prisma } from "@/generated/prisma/client";
import { TX_OPTIONS } from "@/modules/tenancy/service";
import { gatewayFor, sameToken, type QrisGateway, type QrisStatus } from "./gateway";
import type { z } from "zod";
import type { connectGatewaySchema } from "./schemas";

type Tx = Prisma.TransactionClient;
export type GatewayFactory = (provider: string, secretKey: string) => QrisGateway;

/** How long a dynamic QR stays payable at the counter. */
const QR_TTL_MS = 15 * 60_000;

export const PAYMENT_VIEW = { id: true, amount: true, qrString: true, status: true, expiresAt: true, paidAt: true, saleId: true, providerRef: true } as const;
const view = (p: Pick<GatewayPayment, keyof typeof PAYMENT_VIEW>) => ({ ...p, amount: p.amount.toFixed(2) });
export type QrisPaymentView = ReturnType<typeof view>;

export async function connectGateway(ctx: AppContext, input: z.infer<typeof connectGatewaySchema>) {
  const isLive = input.secretKey.startsWith("xnd_production_");
  const existing = await prisma.paymentGateway.findUnique({ where: { tenantId: ctx.tenantId } });
  const data = {
    provider: input.provider, secretKeyEnc: seal(input.secretKey), callbackTokenEnc: seal(input.callbackToken),
    isLive, isActive: true, connectedById: ctx.membershipId,
  };
  const row = existing
    ? await prisma.paymentGateway.update({ where: { id: existing.id }, data })
    : await prisma.paymentGateway.create({ data: { tenantId: ctx.tenantId, webhookKey: randomBytes(18).toString("base64url"), ...data } });
  await writeAudit(prisma, {
    tenantId: ctx.tenantId, actorId: ctx.membershipId, actorUserId: ctx.userId, action: "qris.gateway.connect",
    entityType: "PaymentGateway", entityId: row.id, after: { provider: input.provider, mode: isLive ? "live" : "test" },
  });
  return row;
}

export async function disconnectGateway(ctx: AppContext) {
  const row = await prisma.paymentGateway.findUnique({ where: { tenantId: ctx.tenantId } });
  if (!row?.isActive) throw new UserError("Gateway QRIS belum tersambung");
  await prisma.paymentGateway.update({ where: { id: row.id }, data: { isActive: false } });
  await writeAudit(prisma, {
    tenantId: ctx.tenantId, actorId: ctx.membershipId, actorUserId: ctx.userId, action: "qris.gateway.disconnect",
    entityType: "PaymentGateway", entityId: row.id, before: { provider: row.provider },
  });
}

async function activeGateway(tenantId: string, factory: GatewayFactory) {
  const row = await prisma.paymentGateway.findUnique({ where: { tenantId } });
  if (!row?.isActive) return null;
  return { row, gateway: factory(row.provider, open(row.secretKeyEnc)) };
}

/**
 * Creates (or reuses) a dynamic QRIS for the amount at the active outlet.
 * Reuse avoids double charges when the cashier taps twice: a still-open QR for the same amount,
 * or a QR already paid but not yet used by a sale, is returned instead of a new one.
 */
export async function createQrisPayment(ctx: AppContext, amount: number, factory: GatewayFactory = gatewayFor) {
  const gw = await activeGateway(ctx.tenantId, factory);
  if (!gw) throw new UserError("QRIS dinamis belum diaktifkan. Sambungkan akun gateway di Pengaturan > Pembayaran QRIS, atau pakai QRIS manual.");
  const now = new Date();
  const reusable = await prisma.gatewayPayment.findFirst({
    where: {
      tenantId: ctx.tenantId, outletId: ctx.activeOutletId, amount: money(amount).toFixed(2), saleId: null,
      OR: [{ status: "PAID" }, { status: "PENDING", createdById: ctx.membershipId, expiresAt: { gt: new Date(now.getTime() + 2 * 60_000) } }],
    },
    orderBy: [{ status: "desc" }, { createdAt: "desc" }],
    select: PAYMENT_VIEW,
  });
  if (reusable) return view(reusable);

  const referenceId = `KVQ-${randomBytes(9).toString("base64url")}`;
  const expiresAt = new Date(now.getTime() + QR_TTL_MS);
  let charge;
  try {
    charge = await gw.gateway.createQris({ referenceId, amount, expiresAt, description: `KasiVO ${ctx.tenantName}` });
  } catch (err) {
    console.error("[qris] create failed", err);
    const status = (err as { status?: number }).status;
    throw new UserError(status === 401 || status === 403
      ? "Gateway menolak kunci API toko. Periksa kunci di Pengaturan > Pembayaran QRIS, atau pakai QRIS manual."
      : "Gagal membuat QRIS. Coba lagi atau pakai QRIS manual.");
  }
  const p = await prisma.gatewayPayment.create({
    data: {
      tenantId: ctx.tenantId, outletId: ctx.activeOutletId, provider: gw.row.provider, providerRef: charge.ref, referenceId,
      amount: money(amount).toFixed(2), qrString: charge.qrString, expiresAt: charge.expiresAt, createdById: ctx.membershipId,
    },
    select: PAYMENT_VIEW,
  });
  return view(p);
}

/** Applies the gateway's status to a payment. Idempotent; a paid status always wins (money was received). */
export async function applyQrisStatus(paymentId: string, remote: QrisStatus) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "GatewayPayment" WHERE "id" = ${paymentId} FOR UPDATE`;
    const p = await tx.gatewayPayment.findUniqueOrThrow({ where: { id: paymentId } });
    if (p.status === "PAID") return p;
    if (remote.status === "PAID") {
      if (money(remote.amount).lt(p.amount)) {
        console.error(`[qris] amount mismatch on ${p.referenceId}: got ${remote.amount}, expected ${p.amount.toFixed(2)}`);
        return p;
      }
      const paid = await tx.gatewayPayment.update({ where: { id: p.id }, data: { status: "PAID", paidAt: remote.paidAt ?? new Date() } });
      await writeAudit(tx, { tenantId: p.tenantId, action: "qris.payment.paid", entityType: "GatewayPayment", entityId: p.id, after: { amount: p.amount.toFixed(2), ref: p.providerRef } });
      return paid;
    }
    if (p.status === "PENDING" && (remote.status === "EXPIRED" || remote.status === "CANCELLED"))
      return tx.gatewayPayment.update({ where: { id: p.id }, data: { status: remote.status } });
    return p;
  }, TX_OPTIONS);
}

/** Cashier screen polling: re-reads the status from the gateway while the QR is open. */
export async function refreshQrisPayment(ctx: AppContext, id: string, factory: GatewayFactory = gatewayFor) {
  const p = await prisma.gatewayPayment.findFirst({ where: { id, tenantId: ctx.tenantId }, select: PAYMENT_VIEW });
  if (!p) throw new UserError("Pembayaran QRIS tidak ditemukan");
  if (p.status === "PAID") return view(p);
  const gw = await activeGateway(ctx.tenantId, factory);
  if (!gw) return view(p);
  try {
    const updated = await applyQrisStatus(p.id, await gw.gateway.getStatus(p.providerRef));
    return view(updated);
  } catch (err) {
    console.error("[qris] status check failed", err);
    return view(p);
  }
}

export async function cancelQrisPayment(ctx: AppContext, id: string) {
  const res = await prisma.gatewayPayment.updateMany({ where: { id, tenantId: ctx.tenantId, status: "PENDING" }, data: { status: "CANCELLED" } });
  return res.count > 0;
}

/**
 * Webhook from a store's gateway. The URL key finds the store, the callback token must match the store's,
 * and the status is re-read with the store's own API key before anything changes.
 */
export async function handleQrisWebhook(webhookKey: string, token: string | null, ref: string | null, factory: GatewayFactory = gatewayFor) {
  const row = await prisma.paymentGateway.findUnique({ where: { webhookKey } });
  if (!row?.isActive) return { status: 404 as const };
  if (!sameToken(token, open(row.callbackTokenEnc))) return { status: 401 as const };
  if (!ref) return { status: 200 as const, result: "ignored" };
  const p = await prisma.gatewayPayment.findUnique({ where: { provider_providerRef: { provider: row.provider, providerRef: ref } } });
  if (!p || p.tenantId !== row.tenantId) return { status: 200 as const, result: "unknown" };
  const remote = await factory(row.provider, open(row.secretKeyEnc)).getStatus(ref);
  const updated = await applyQrisStatus(p.id, remote);
  return { status: 200 as const, result: updated.status };
}

/**
 * Used inside checkout: locks a paid, unused QRIS payment of this outlet and checks its amount.
 * Returns the reference to print on the receipt.
 */
export async function claimQrisPayment(tx: Tx, ctx: AppContext, id: string, amount: Prisma.Decimal) {
  await tx.$queryRaw`SELECT "id" FROM "GatewayPayment" WHERE "id" = ${id} FOR UPDATE`;
  const p = await tx.gatewayPayment.findFirst({ where: { id, tenantId: ctx.tenantId } });
  if (!p) throw new UserError("Pembayaran QRIS tidak ditemukan");
  if (p.outletId !== ctx.activeOutletId) throw new UserError("Pembayaran QRIS ini dibuat di outlet lain");
  if (p.status !== "PAID") throw new UserError("Pembayaran QRIS belum diterima");
  if (p.saleId) throw new UserError("Pembayaran QRIS ini sudah dipakai transaksi lain");
  if (!p.amount.equals(amount)) throw new UserError(`Nominal QRIS (${p.amount.toFixed(0)}) tidak sama dengan nominal pembayaran. Sesuaikan keranjang atau buat QR baru.`);
  return p;
}
