import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

/**
 * A store's own QRIS gateway account. Adapters are per provider; Xendit first.
 * Every status is read back from the gateway API with the store's key: webhook bodies are only a hint.
 */
export type QrisCharge = { ref: string; qrString: string; expiresAt: Date };
export type QrisStatus = { ref: string; status: "PENDING" | "PAID" | "EXPIRED" | "CANCELLED"; amount: number; paidAt: Date | null };

export interface QrisGateway {
  key: string;
  createQris(req: { referenceId: string; amount: number; expiresAt: Date; description: string }): Promise<QrisCharge>;
  getStatus(ref: string): Promise<QrisStatus>;
}

export const QRIS_PROVIDERS = { xendit: "Xendit" } as const;
export type QrisProviderKey = keyof typeof QRIS_PROVIDERS;

export function sameToken(a: string | null, b: string) {
  if (!a || !b) return false;
  return timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());
}

/** Xendit Payments API v3 (https://docs.xendit.co/apidocs/create-payment-request), channel QRIS. */
export function xenditQris(secretKey: string, baseUrl = process.env.XENDIT_API_BASE_URL || "https://api.xendit.co"): QrisGateway {
  const headers = {
    Authorization: `Basic ${Buffer.from(`${secretKey}:`).toString("base64")}`,
    "Content-Type": "application/json",
    "api-version": "2024-11-11",
  };
  async function call(path: string, init?: RequestInit) {
    const res = await fetch(`${baseUrl}${path}`, { ...init, headers, cache: "no-store", signal: AbortSignal.timeout(15_000) });
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const err = new Error(`Xendit ${res.status}: ${String(body.error_code ?? "")} ${String(body.message ?? "")}`) as Error & { status?: number; code?: string };
      err.status = res.status;
      err.code = String(body.error_code ?? "");
      throw err;
    }
    return body;
  }
  return {
    key: "xendit",
    async createQris(req) {
      const b = await call("/v3/payment_requests", {
        method: "POST",
        body: JSON.stringify({
          reference_id: req.referenceId,
          type: "PAY",
          country: "ID",
          currency: "IDR",
          request_amount: req.amount,
          capture_method: "AUTOMATIC",
          channel_code: "QRIS",
          channel_properties: { expires_at: req.expiresAt.toISOString() },
          description: req.description,
        }),
      });
      const actions = (b.actions as { descriptor?: string; value?: string }[] | undefined) ?? [];
      const qr = actions.find((a) => a.descriptor === "QR_STRING")?.value;
      if (!qr) throw new Error("Xendit: no QR_STRING in response");
      return { ref: String(b.payment_request_id), qrString: qr, expiresAt: req.expiresAt };
    },
    async getStatus(ref) {
      const b = await call(`/v3/payment_requests/${encodeURIComponent(ref)}`);
      const s = String(b.status);
      const status = s === "SUCCEEDED" ? "PAID" : s === "EXPIRED" ? "EXPIRED" : s === "CANCELED" || s === "FAILED" ? "CANCELLED" : "PENDING";
      const captures = (b.captures as { capture_amount?: number }[] | undefined) ?? [];
      const captured = captures.reduce((a, c) => a + Number(c.capture_amount ?? 0), 0);
      return { ref, status, amount: captured || Number(b.request_amount ?? 0), paidAt: status === "PAID" ? new Date(String(b.updated ?? new Date().toISOString())) : null };
    },
  };
}

export function gatewayFor(provider: string, secretKey: string): QrisGateway {
  if (provider === "xendit") return xenditQris(secretKey);
  throw new Error(`Unknown QRIS provider ${provider}`);
}
