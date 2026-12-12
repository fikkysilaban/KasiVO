import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Payment gateway used by KasiVO itself to collect subscription fees.
 * (Separate from the stores' own QRIS accounts: here KasiVO is the merchant.)
 * Configured with environment variables only; when nothing is set, online payment is shown as unavailable.
 */
export type CheckoutRequest = {
  invoiceNumber: string;
  amount: number;
  description: string;
  payerEmail: string;
  expiresInSeconds: number;
  successUrl: string;
  failureUrl: string;
};

export type RemoteInvoice = { ref: string; status: "PENDING" | "PAID" | "EXPIRED"; amount: number; paidAt: Date | null; externalId: string };

export interface BillingProvider {
  key: string;
  label: string;
  createCheckout(req: CheckoutRequest): Promise<{ ref: string; url: string; expiresAt: Date }>;
  /** Re-reads the invoice from the gateway: webhook bodies are never trusted on their own. */
  fetchInvoice(ref: string): Promise<RemoteInvoice>;
  verifyWebhook(headers: Headers): boolean;
}

function sameSecret(a: string, b: string) {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

/** Xendit Invoice API (https://docs.xendit.co/create-a-checkout-page-via-api). */
export function xenditProvider(secretKey: string, callbackToken: string, baseUrl = "https://api.xendit.co"): BillingProvider {
  const auth = `Basic ${Buffer.from(`${secretKey}:`).toString("base64")}`;

  async function call(path: string, init?: RequestInit) {
    const res = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: { Authorization: auth, "Content-Type": "application/json", ...(init?.headers ?? {}) },
      cache: "no-store",
    });
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) throw new Error(`Xendit ${res.status}: ${String(body.error_code ?? "")} ${String(body.message ?? "")}`);
    return body;
  }

  function toRemote(b: Record<string, unknown>): RemoteInvoice {
    const s = String(b.status);
    const status = s === "PAID" || s === "SETTLED" ? "PAID" : s === "EXPIRED" ? "EXPIRED" : "PENDING";
    return {
      ref: String(b.id),
      externalId: String(b.external_id ?? ""),
      status,
      amount: Number(b.paid_amount ?? b.amount ?? 0),
      paidAt: b.paid_at ? new Date(String(b.paid_at)) : null,
    };
  }

  return {
    key: "xendit",
    label: "Xendit",
    async createCheckout(req) {
      const b = await call("/v2/invoices", {
        method: "POST",
        body: JSON.stringify({
          external_id: req.invoiceNumber,
          amount: req.amount,
          currency: "IDR",
          description: req.description,
          payer_email: req.payerEmail,
          invoice_duration: req.expiresInSeconds,
          success_redirect_url: req.successUrl,
          failure_redirect_url: req.failureUrl,
        }),
      });
      return {
        ref: String(b.id),
        url: String(b.invoice_url),
        expiresAt: b.expiry_date ? new Date(String(b.expiry_date)) : new Date(Date.now() + req.expiresInSeconds * 1000),
      };
    },
    async fetchInvoice(ref) {
      return toRemote(await call(`/v2/invoices/${encodeURIComponent(ref)}`));
    },
    verifyWebhook(headers) {
      const token = headers.get("x-callback-token");
      return Boolean(token && callbackToken && sameSecret(token, callbackToken));
    },
  };
}

export function getBillingProvider(): BillingProvider | null {
  const key = process.env.KASIVO_BILLING_PROVIDER;
  if (key === "xendit" && process.env.XENDIT_SECRET_KEY && process.env.XENDIT_CALLBACK_TOKEN)
    return xenditProvider(process.env.XENDIT_SECRET_KEY, process.env.XENDIT_CALLBACK_TOKEN, process.env.XENDIT_API_BASE_URL || undefined);
  return null;
}
