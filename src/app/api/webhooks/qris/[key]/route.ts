import { NextResponse } from "next/server";
import { handleQrisWebhook } from "@/modules/qris/service";

/**
 * Payment notifications from a store's own gateway account (Xendit "payment.capture" and friends).
 * The body is only used to find the payment; its status is re-read from the gateway with the store's key.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/webhooks/qris/[key]">) {
  const { key } = await ctx.params;
  const body = (await request.json().catch(() => null)) as { data?: { payment_request_id?: unknown }; payment_request_id?: unknown } | null;
  const raw = body?.data?.payment_request_id ?? body?.payment_request_id;
  const ref = typeof raw === "string" && raw.length <= 120 ? raw : null;
  try {
    const r = await handleQrisWebhook(key, request.headers.get("x-callback-token"), ref);
    return NextResponse.json(r.status === 200 ? { ok: true, result: r.result } : { error: r.status === 401 ? "unauthorized" : "not found" }, { status: r.status });
  } catch (err) {
    console.error("[qris-webhook]", err);
    return NextResponse.json({ error: "retry" }, { status: 500 });
  }
}
