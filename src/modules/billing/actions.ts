"use server";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { toActionError, UserError, type ActionState } from "@/lib/action";
import { requirePermission } from "@/lib/session";
import { createInvoiceSchema } from "./schemas";
import { cancelInvoice, createInvoice, syncInvoice } from "./service";
import { getBillingProvider } from "./provider";
import type { BillingMonths, PlanKey } from "./plans";

async function appUrl() {
  if (process.env.BETTER_AUTH_URL) return process.env.BETTER_AUTH_URL;
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
}

export type CheckoutState = (ActionState & { url?: string }) | null;

export async function createInvoiceAction(_prev: CheckoutState, formData: FormData): Promise<CheckoutState> {
  try {
    const ctx = await requirePermission("billing.manage");
    const input = createInvoiceSchema.parse(Object.fromEntries(formData));
    const inv = await createInvoice(ctx, { planKey: input.planKey as PlanKey, months: input.months as BillingMonths }, getBillingProvider(), await appUrl());
    revalidatePath("/settings/billing");
    return { ok: true, message: `Tagihan ${inv.number} dibuat`, url: inv.paymentUrl ?? undefined };
  } catch (err) {
    return toActionError(err);
  }
}

export async function cancelInvoiceAction(invoiceId: string): Promise<ActionState> {
  try {
    const ctx = await requirePermission("billing.manage");
    await cancelInvoice(ctx, invoiceId);
    revalidatePath("/settings/billing");
    return { ok: true, message: "Tagihan dibatalkan" };
  } catch (err) {
    return toActionError(err);
  }
}

/** "Cek status": asks the gateway directly, in case a webhook was delayed. */
export async function refreshInvoiceAction(invoiceId: string): Promise<ActionState> {
  try {
    const ctx = await requirePermission("billing.manage");
    const inv = await prisma.billingInvoice.findFirst({ where: { id: invoiceId, tenantId: ctx.tenantId } });
    if (!inv?.providerRef) throw new UserError("Tagihan tidak ditemukan");
    const provider = getBillingProvider();
    if (!provider || provider.key !== inv.provider) throw new UserError("Pembayaran online belum diaktifkan");
    const r = await syncInvoice(provider, inv.providerRef);
    revalidatePath("/", "layout");
    const msg = { paid: "Pembayaran diterima. Langganan aktif.", "already-paid": "Tagihan sudah lunas.", expired: "Tagihan kedaluwarsa.", pending: "Belum ada pembayaran.", underpaid: "Nominal pembayaran kurang. Hubungi dukungan KasiVO.", unknown: "Tagihan tidak ditemukan di gateway." }[r.result];
    return { ok: r.result === "paid" || r.result === "already-paid", message: msg };
  } catch (err) {
    return toActionError(err);
  }
}
