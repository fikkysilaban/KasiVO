/** Subscriptions & billing (Phase 4): trial, plan limits, invoices, payment webhook, read-only rule. */
import { TEST_BILLING } from "./billing-fixture";
import "dotenv/config";
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import type { AppContext } from "@/lib/session";
import { allowedWhileReadOnly } from "@/lib/session";
import { SYSTEM_ROLES } from "@/lib/permissions";
import { registerBusiness } from "@/modules/tenancy/service";
import { outletSchema } from "@/modules/outlets/schemas";
import { saveOutlet, setOutletActive } from "@/modules/outlets/service";
import { applyRemoteInvoice, cancelInvoice, createInvoice, syncInvoice } from "@/modules/billing/service";
import type { BillingProvider, RemoteInvoice } from "@/modules/billing/provider";
import { PLANS } from "@/modules/billing/plans";

const tag = randomBytes(4).toString("hex");
let owner: AppContext;
let tenantId: string;
let n = 0;

/** In-memory gateway: records links and lets the test decide what the gateway reports. */
function fakeProvider() {
  const remote = new Map<string, RemoteInvoice>();
  const p: BillingProvider & { remote: typeof remote } = {
    key: "fake", label: "Fake", remote,
    async createCheckout(req) {
      const ref = `fake-${tag}-${++n}`;
      remote.set(ref, { ref, externalId: req.invoiceNumber, status: "PENDING", amount: req.amount, paidAt: null });
      return { ref, url: `https://pay.example/${ref}`, expiresAt: new Date(Date.now() + req.expiresInSeconds * 1000) };
    },
    async fetchInvoice(ref) { return remote.get(ref)!; },
    verifyWebhook: () => true,
  };
  return p;
}
const outletInput = (name: string) => outletSchema.parse({ name, timezone: "Asia/Jakarta", taxMode: "NONE", taxRate: "0", serviceChargeRate: "0" });

beforeAll(async () => {
  const r = await registerBusiness({ businessName: "Toko Langganan", outletName: "Pusat", ownerName: "Pemilik", email: `bill-${tag}@test.kasivo.local`, password: "rahasia-123" });
  tenantId = r.tenantId;
  const outlet = await prisma.outlet.findFirstOrThrow({ where: { tenantId } });
  owner = {
    userId: r.userId, userName: "Pemilik", email: `bill-${tag}@test.kasivo.local`, membershipId: r.membershipId, tenantId, tenantName: "Toko Langganan", isDemo: false,
    roleKey: "owner", roleName: "Pemilik", permissions: new Set<string>(SYSTEM_ROLES.owner.permissions),
    outlets: [{ id: outlet.id, name: outlet.name, code: outlet.code, timezone: outlet.timezone }], activeOutletId: outlet.id, billing: TEST_BILLING,
  };
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("billing", () => {
  it("a new business starts a 14-day Pro trial", async () => {
    const sub = await prisma.subscription.findUniqueOrThrow({ where: { tenantId } });
    expect(sub).toMatchObject({ planKey: "pro", status: "TRIALING" });
    const days = (sub.currentPeriodEnd.getTime() - sub.currentPeriodStart.getTime()) / 86_400_000;
    expect(days).toBe(14);
  });

  it("enforces the outlet limit on create and on re-activation, never deleting anything", async () => {
    await saveOutlet(owner, outletInput("Cabang 2"));
    const third = await saveOutlet(owner, outletInput("Cabang 3"));
    await expect(saveOutlet(owner, outletInput("Cabang 4"))).rejects.toThrow("Paket Pro maksimal 3 outlet aktif");
    await setOutletActive(owner, third.id, false);
    await saveOutlet(owner, outletInput("Cabang 4"));
    await expect(setOutletActive(owner, third.id, true)).rejects.toThrow("maksimal 3 outlet");
    expect(await prisma.outlet.count({ where: { tenantId } })).toBe(4);
  });

  it("refuses a plan the current usage does not fit, and refuses without a gateway", async () => {
    const provider = fakeProvider();
    await expect(createInvoice(owner, { planKey: "basic", months: 1 }, provider, "http://localhost:3000")).rejects.toThrow("Paket Basic tidak cukup: 3 outlet aktif (maks 1)");
    await expect(createInvoice(owner, { planKey: "pro", months: 1 }, null, "http://localhost:3000")).rejects.toThrow("belum diaktifkan");
  });

  it("creates one invoice per plan/period with the server-side price and activates it once paid", async () => {
    const provider = fakeProvider();
    const inv = await createInvoice(owner, { planKey: "pro", months: 12 }, provider, "http://localhost:3000");
    expect(inv.amount.toFixed(0)).toBe(String(PLANS.pro.monthlyPrice * 10));
    expect(inv.paymentUrl).toMatch(/^https:\/\/pay\.example\//);
    const again = await createInvoice(owner, { planKey: "pro", months: 12 }, provider, "http://localhost:3000");
    expect(again.id).toBe(inv.id);

    expect((await syncInvoice(provider, inv.providerRef!)).result).toBe("pending");
    const r = provider.remote.get(inv.providerRef!)!;
    provider.remote.set(r.ref, { ...r, status: "PAID", paidAt: new Date() });
    expect((await syncInvoice(provider, inv.providerRef!)).result).toBe("paid");
    expect((await syncInvoice(provider, inv.providerRef!)).result).toBe("already-paid");

    const sub = await prisma.subscription.findUniqueOrThrow({ where: { tenantId } });
    expect(sub).toMatchObject({ planKey: "pro", status: "ACTIVE" });
    expect(sub.currentPeriodEnd.getTime() - Date.now()).toBeGreaterThan(360 * 86_400_000);
    const paid = await prisma.billingInvoice.findUniqueOrThrow({ where: { id: inv.id } });
    expect(paid.status).toBe("PAID");
    expect(await prisma.auditLog.count({ where: { tenantId, action: "billing.invoice.paid" } })).toBe(1);
  });

  it("ignores underpayment and unknown invoices; a cancelled invoice that still gets paid activates", async () => {
    const provider = fakeProvider();
    const inv = await createInvoice(owner, { planKey: "business", months: 1 }, provider, "http://localhost:3000");
    const r = provider.remote.get(inv.providerRef!)!;
    expect((await applyRemoteInvoice("fake", { ...r, status: "PAID", amount: 1000 })).result).toBe("underpaid");
    expect((await applyRemoteInvoice("fake", { ...r, ref: "nope", status: "PAID" })).result).toBe("unknown");

    await cancelInvoice(owner, inv.id);
    await expect(cancelInvoice(owner, inv.id)).rejects.toThrow("belum dibayar");
    const before = await prisma.subscription.findUniqueOrThrow({ where: { tenantId } });
    expect((await applyRemoteInvoice("fake", { ...r, status: "PAID", paidAt: new Date() })).result).toBe("paid");
    const after = await prisma.subscription.findUniqueOrThrow({ where: { tenantId } });
    expect(after.planKey).toBe("business");
    // Upgrade credit: ~1 year of unused Pro (249k) becomes ~182 days of Business (499k), on top of the paid month.
    const leftDays = (before.currentPeriodEnd.getTime() - Date.now()) / 86_400_000;
    const expected = Date.now() + (30 + (leftDays * PLANS.pro.monthlyPrice) / PLANS.business.monthlyPrice) * 86_400_000;
    expect(Math.abs(after.currentPeriodEnd.getTime() - expected)).toBeLessThan(2 * 86_400_000);
  });

  it("read-only keeps viewing, exporting and paying available", () => {
    expect(allowedWhileReadOnly("product.view")).toBe(true);
    expect(allowedWhileReadOnly("sale.view.own")).toBe(true);
    expect(allowedWhileReadOnly("report.export")).toBe(true);
    expect(allowedWhileReadOnly("billing.manage")).toBe(true);
    expect(allowedWhileReadOnly("pos.sale.create")).toBe(false);
    expect(allowedWhileReadOnly("product.manage")).toBe(false);
  });
});
