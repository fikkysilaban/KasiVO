import { afterEach, describe, expect, it, vi } from "vitest";
import { xenditQris } from "../gateway";

afterEach(() => vi.unstubAllGlobals());

describe("xenditQris", () => {
  it("creates a QRIS payment request and reads the QR string", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      payment_request_id: "pr-1", status: "REQUIRES_ACTION",
      actions: [{ type: "PRESENT_TO_CUSTOMER", descriptor: "QR_STRING", value: "000201010212" }],
    }), { status: 201 }));
    vi.stubGlobal("fetch", fetch);
    const r = await xenditQris("xnd_development_abc", "https://x.test").createQris({ referenceId: "KVQ-1", amount: 15000, expiresAt: new Date("2026-12-12T10:00:00Z"), description: "t" });
    expect(r).toMatchObject({ ref: "pr-1", qrString: "000201010212" });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://x.test/v3/payment_requests");
    expect(init.headers["api-version"]).toBe("2024-11-11");
    expect(init.headers.Authorization).toBe(`Basic ${Buffer.from("xnd_development_abc:").toString("base64")}`);
    expect(JSON.parse(init.body)).toMatchObject({ reference_id: "KVQ-1", channel_code: "QRIS", request_amount: 15000, currency: "IDR", country: "ID", type: "PAY" });
  });

  it("maps statuses and captured amounts", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: "SUCCEEDED", request_amount: 15000, captures: [{ capture_amount: 15000 }] }))));
    expect(await xenditQris("k", "https://x.test").getStatus("pr-1")).toMatchObject({ status: "PAID", amount: 15000 });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: "EXPIRED", request_amount: 15000 }))));
    expect((await xenditQris("k", "https://x.test").getStatus("pr-1")).status).toBe("EXPIRED");
  });

  it("surfaces auth errors with the HTTP status", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ error_code: "INVALID_API_KEY", message: "bad" }), { status: 401 })));
    await expect(xenditQris("k", "https://x.test").getStatus("pr-1")).rejects.toMatchObject({ status: 401 });
  });
});
