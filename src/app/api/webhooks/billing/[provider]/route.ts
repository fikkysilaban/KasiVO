import { NextResponse } from "next/server";
import { getBillingProvider } from "@/modules/billing/provider";
import { syncInvoice } from "@/modules/billing/service";

/**
 * Payment notifications for KasiVO subscription invoices.
 * The shared callback token is verified, then the invoice is re-read from the gateway API,
 * so a forged or replayed body cannot activate a plan. Processing is idempotent.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/webhooks/billing/[provider]">) {
  const { provider: key } = await ctx.params;
  const provider = getBillingProvider();
  if (!provider || provider.key !== key) return NextResponse.json({ error: "not configured" }, { status: 404 });
  if (!provider.verifyWebhook(request.headers)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { id?: unknown } | null;
  const ref = typeof body?.id === "string" ? body.id : null;
  if (!ref) return NextResponse.json({ error: "missing id" }, { status: 400 });
  try {
    const r = await syncInvoice(provider, ref);
    return NextResponse.json({ ok: true, result: r.result });
  } catch (err) {
    console.error("[billing-webhook]", err);
    // 5xx makes the gateway retry later.
    return NextResponse.json({ error: "retry" }, { status: 500 });
  }
}
