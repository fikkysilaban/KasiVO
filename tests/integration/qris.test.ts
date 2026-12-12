/** Dynamic QRIS through the store's own gateway (Phase 4). */
import { TEST_BILLING } from "./billing-fixture";
import "dotenv/config";
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import type { AppContext } from "@/lib/session";
import { SYSTEM_ROLES } from "@/lib/permissions";
import { open } from "@/lib/secret-box";
import { registerBusiness } from "@/modules/tenancy/service";
import { createProduct } from "@/modules/catalog/service";
import { productSchema } from "@/modules/catalog/schemas";
import { checkout } from "@/modules/sales/service";
import { checkoutSchema } from "@/modules/sales/schemas";
import { openShift } from "@/modules/shifts/service";
import { connectGatewaySchema } from "@/modules/qris/schemas";
import { cancelQrisPayment, connectGateway, createQrisPayment, disconnectGateway, handleQrisWebhook, refreshQrisPayment, type GatewayFactory } from "@/modules/qris/service";
import type { QrisStatus } from "@/modules/qris/gateway";

const tag = randomBytes(4).toString("hex");
const KEY = `xnd_development_${randomBytes(16).toString("hex")}`;
const TOKEN = `tok-${tag}-verification`;
let owner: AppContext;
let tenantId: string;
let teh: string; // 12.000, no tax

/** Fake gateway: remembers charges; the test flips their status like the customer's bank would. */
const remote = new Map<string, QrisStatus & { referenceId: string }>();
let seenKey = "";
let n = 0;
const factory: GatewayFactory = (provider, secretKey) => {
  seenKey = secretKey;
  return {
    key: provider,
    async createQris(req) {
      const ref = `pr-${tag}-${++n}`;
      remote.set(ref, { ref, referenceId: req.referenceId, status: "PENDING", amount: req.amount, paidAt: null });
      return { ref, qrString: `00020101021226QRIS${ref}`, expiresAt: req.expiresAt };
    },
    async getStatus(ref) { return remote.get(ref)!; },
  };
};
const pay = (ref: string, amount?: number) => { const r = remote.get(ref)!; remote.set(ref, { ...r, status: "PAID", amount: amount ?? r.amount, paidAt: new Date() }); };
const refOf = async (id: string) => (await prisma.gatewayPayment.findUniqueOrThrow({ where: { id } })).providerRef;
const sell = (gatewayPaymentId: string, amount = "12000", qty = "1") => checkout(owner, checkoutSchema.parse({
  idempotencyKey: randomUUID(), items: [{ variantId: teh, quantity: qty }], payments: [{ method: "QRIS", amount, gatewayPaymentId }],
}));

beforeAll(async () => {
  const r = await registerBusiness({ businessName: "Warung QRIS", outletName: "Pusat", ownerName: "Pemilik", email: `qris-${tag}@test.kasivo.local`, password: "rahasia-123" });
  tenantId = r.tenantId;
  const outlet = await prisma.outlet.findFirstOrThrow({ where: { tenantId } });
  owner = {
    userId: r.userId, userName: "Pemilik", email: "", membershipId: r.membershipId, tenantId, tenantName: "Warung QRIS", isDemo: false,
    roleKey: "owner", roleName: "Pemilik", permissions: new Set<string>(SYSTEM_ROLES.owner.permissions),
    outlets: [{ id: outlet.id, name: outlet.name, code: outlet.code, timezone: outlet.timezone }], activeOutletId: outlet.id, billing: TEST_BILLING,
  };
  const id = (await createProduct(owner, productSchema.parse({ name: "Teh Manis", unit: "cup", status: "ACTIVE", variants: [{ values: [], sellingPrice: "12000", costPrice: "3000" }] })))!;
  teh = (await prisma.productVariant.findFirstOrThrow({ where: { productId: id } })).id;
  await openShift(owner, "0");
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("dynamic QRIS", () => {
  it("needs a connected gateway; keys are stored encrypted", async () => {
    await expect(createQrisPayment(owner, 12000, factory)).rejects.toThrow("QRIS dinamis belum diaktifkan");
    expect(() => connectGatewaySchema.parse({ provider: "xendit", secretKey: "sk_live_123", callbackToken: TOKEN })).toThrow();
    await connectGateway(owner, connectGatewaySchema.parse({ provider: "xendit", secretKey: KEY, callbackToken: TOKEN }));
    const row = await prisma.paymentGateway.findUniqueOrThrow({ where: { tenantId } });
    expect(row.secretKeyEnc).not.toContain(KEY);
    expect(open(row.secretKeyEnc)).toBe(KEY);
    expect(row.isLive).toBe(false);
  });

  it("creates a QR, reuses it on a double tap, and confirms payment by polling", async () => {
    const p = await createQrisPayment(owner, 12000, factory);
    expect(seenKey).toBe(KEY);
    expect(p).toMatchObject({ status: "PENDING", amount: "12000.00" });
    expect((await createQrisPayment(owner, 12000, factory)).id).toBe(p.id);

    await expect(sell(p.id)).rejects.toThrow("belum diterima");
    pay(await refOf(p.id));
    expect((await refreshQrisPayment(owner, p.id, factory)).status).toBe("PAID");

    const s = await sell(p.id);
    const payment = await prisma.salePayment.findFirstOrThrow({ where: { saleId: s.id } });
    expect(payment).toMatchObject({ method: "QRIS" });
    expect(payment.reference).toMatch(/^QRIS KVQ-/);
    expect((await prisma.gatewayPayment.findUniqueOrThrow({ where: { id: p.id } })).saleId).toBe(s.id);
    await expect(sell(p.id)).rejects.toThrow("sudah dipakai");
  });

  it("refuses a payment whose amount does not match the payment line", async () => {
    const p = await createQrisPayment(owner, 24000, factory);
    pay(await refOf(p.id));
    await refreshQrisPayment(owner, p.id, factory);
    await expect(sell(p.id, "12000")).rejects.toThrow("tidak sama");
    // Same cart value (2 teas) works.
    expect((await sell(p.id, "24000", "2")).total.toFixed(0)).toBe("24000");
  });

  it("webhook: wrong token is rejected, underpayment is ignored, the right one marks it paid", async () => {
    const row = await prisma.paymentGateway.findUniqueOrThrow({ where: { tenantId } });
    const p = await createQrisPayment(owner, 36000, factory);
    const ref = await refOf(p.id);
    expect((await handleQrisWebhook(row.webhookKey, "salah", ref, factory)).status).toBe(401);
    expect((await handleQrisWebhook("tidak-ada", TOKEN, ref, factory)).status).toBe(404);

    pay(ref, 1000);
    expect((await handleQrisWebhook(row.webhookKey, TOKEN, ref, factory)).result).toBe("PENDING");
    pay(ref, 36000);
    expect((await handleQrisWebhook(row.webhookKey, TOKEN, ref, factory)).result).toBe("PAID");
    expect((await handleQrisWebhook(row.webhookKey, TOKEN, ref, factory)).result).toBe("PAID");
    expect(await prisma.auditLog.count({ where: { tenantId, action: "qris.payment.paid", entityId: p.id } })).toBe(1);
  });

  it("a cancelled QR that still gets paid is offered again for the same amount", async () => {
    const p = await createQrisPayment(owner, 48000, factory);
    expect(await cancelQrisPayment(owner, p.id)).toBe(true);
    const row = await prisma.paymentGateway.findUniqueOrThrow({ where: { tenantId } });
    pay(await refOf(p.id));
    await handleQrisWebhook(row.webhookKey, TOKEN, await refOf(p.id), factory);
    const again = await createQrisPayment(owner, 48000, factory);
    expect(again).toMatchObject({ id: p.id, status: "PAID" });
  });

  it("disconnecting keeps history and turns dynamic QRIS off", async () => {
    await disconnectGateway(owner);
    await expect(createQrisPayment(owner, 12000, factory)).rejects.toThrow("belum diaktifkan");
    expect(await prisma.gatewayPayment.count({ where: { tenantId } })).toBe(4);
  });
});
