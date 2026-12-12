import { createServer, type Server } from "node:http";

/**
 * Local stand-in for the Xendit Invoice API, used only by e2e tests.
 * Start the app with KASIVO_BILLING_PROVIDER=xendit, XENDIT_API_BASE_URL=http://localhost:4010,
 * XENDIT_SECRET_KEY=xnd_development_mock and XENDIT_CALLBACK_TOKEN=mock-callback-token.
 * The hosted payment page (/pay/<id>) marks the invoice paid, sends the callback, and redirects back.
 */
export const MOCK_PORT = 4010;
export const MOCK_CALLBACK_TOKEN = "mock-callback-token";

type Inv = { id: string; external_id: string; amount: number; status: string; paid_amount?: number; paid_at?: string; success_redirect_url: string };

type Pr = { payment_request_id: string; reference_id: string; request_amount: number; status: string; updated: string };

/** Payment requests (QRIS) created by stores, so a test can "pay" one and send the store's webhook. */
export const qrisRequests = new Map<string, Pr>();

/** Simulates the customer paying a QRIS: marks it succeeded and posts the webhook to the store's URL. */
export async function payQris(webhookUrl: string, token: string, ref?: string) {
  const pr = ref ? qrisRequests.get(ref) : [...qrisRequests.values()].at(-1);
  if (!pr) throw new Error("no QRIS payment request");
  Object.assign(pr, { status: "SUCCEEDED", updated: new Date().toISOString() });
  return fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-callback-token": token },
    body: JSON.stringify({ event: "payment.capture", data: { payment_request_id: pr.payment_request_id, reference_id: pr.reference_id, status: "SUCCEEDED" } }),
  });
}

export function startXenditMock(appUrl: string): Promise<Server> {
  const invoices = new Map<string, Inv>();
  let n = 0;
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", `http://localhost:${MOCK_PORT}`);
    const json = (code: number, body: unknown) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
    if (req.method === "POST" && url.pathname === "/v2/invoices") {
      if (!req.headers.authorization?.startsWith("Basic ")) return json(401, { error_code: "INVALID_API_KEY" });
      let raw = "";
      for await (const c of req) raw += c;
      const b = JSON.parse(raw);
      const id = `mockinv_${Date.now()}_${++n}`;
      invoices.set(id, { id, external_id: b.external_id, amount: b.amount, status: "PENDING", success_redirect_url: b.success_redirect_url });
      return json(200, { id, external_id: b.external_id, amount: b.amount, status: "PENDING", invoice_url: `http://localhost:${MOCK_PORT}/pay/${id}`, expiry_date: new Date(Date.now() + b.invoice_duration * 1000).toISOString() });
    }
    if (req.method === "POST" && url.pathname === "/v3/payment_requests") {
      if (req.headers["api-version"] !== "2024-11-11") return json(400, { error_code: "API_VERSION_REQUIRED" });
      let raw = "";
      for await (const c of req) raw += c;
      const b = JSON.parse(raw);
      if (b.channel_code !== "QRIS") return json(400, { error_code: "UNSUPPORTED_CHANNEL" });
      const id = `pr-mock-${Date.now()}-${++n}`;
      const pr = { payment_request_id: id, reference_id: b.reference_id, request_amount: b.request_amount, status: "REQUIRES_ACTION", updated: new Date().toISOString() };
      qrisRequests.set(id, pr);
      return json(201, { ...pr, actions: [{ type: "PRESENT_TO_CUSTOMER", descriptor: "QR_STRING", value: `00020101021226670016ID.CO.QRIS.WWW${id}5303360540${b.request_amount}6304ABCD` }] });
    }
    const prGet = url.pathname.match(/^\/v3\/payment_requests\/(.+)$/);
    if (req.method === "GET" && prGet) {
      const pr = qrisRequests.get(decodeURIComponent(prGet[1]));
      return pr ? json(200, { ...pr, captures: pr.status === "SUCCEEDED" ? [{ capture_amount: pr.request_amount }] : [] }) : json(404, { error_code: "DATA_NOT_FOUND" });
    }
    const get = url.pathname.match(/^\/v2\/invoices\/(.+)$/);
    if (req.method === "GET" && get) {
      const inv = invoices.get(decodeURIComponent(get[1]));
      return inv ? json(200, inv) : json(404, { error_code: "INVOICE_NOT_FOUND_ERROR" });
    }
    const pay = url.pathname.match(/^\/pay\/(.+)$/);
    if (pay) {
      const inv = invoices.get(pay[1]);
      if (!inv) return json(404, {});
      if (req.method === "GET") {
        res.writeHead(200, { "Content-Type": "text/html" });
        return res.end(`<html><body><h1>Pembayaran uji ${inv.external_id}</h1><p>Rp ${inv.amount}</p><form method="post"><button>Bayar sekarang</button></form></body></html>`);
      }
      Object.assign(inv, { status: "PAID", paid_amount: inv.amount, paid_at: new Date().toISOString() });
      await fetch(`${appUrl}/api/webhooks/billing/xendit`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-callback-token": MOCK_CALLBACK_TOKEN },
        body: JSON.stringify({ id: inv.id, external_id: inv.external_id, status: "PAID" }),
      });
      res.writeHead(303, { Location: inv.success_redirect_url });
      return res.end();
    }
    json(404, {});
  });
  return new Promise((resolve) => server.listen(MOCK_PORT, () => resolve(server)));
}
