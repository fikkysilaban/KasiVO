import "dotenv/config";
import { expect, test } from "@playwright/test";
import pg from "pg";
import type { Server } from "node:http";
import { startXenditMock } from "./support/xendit-mock";

/**
 * Phase 4: subscriptions. Needs the app started with the Xendit mock settings (see support/xendit-mock.ts).
 */
const tag = Date.now().toString(36);
const email = `billing-${tag}@e2e.kasivo.local`;
test.use({ extraHTTPHeaders: { "x-forwarded-for": "10.20.30.49" } });

let mock: Server;
const db = new pg.Client({ connectionString: process.env.DATABASE_URL?.replace(/\?.*$/, "") });
test.beforeAll(async ({ baseURL }) => {
  mock = await startXenditMock(baseURL!);
  await db.connect();
});
test.afterAll(async () => {
  mock?.close();
  await db.end();
});

async function setPeriodEnd(daysFromNow: number, status = "TRIALING") {
  await db.query(
    `UPDATE "Subscription" s SET "currentPeriodEnd" = now() + ($1 || ' days')::interval, "status" = $2::"SubscriptionStatus"
     FROM "Membership" m JOIN "user" u ON u.id = m."userId" WHERE m."tenantId" = s."tenantId" AND u.email = $3`,
    [String(daysFromNow), status, email],
  );
}

test("trial, read-only after expiry, pay a plan through the gateway", async ({ page, request }) => {
  await page.goto("/register");
  await page.getByLabel("Nama usaha").fill(`Toko Langganan ${tag}`);
  await page.getByLabel("Nama outlet pertama").fill("Pusat");
  await page.getByLabel("Nama Anda").fill("Pemilik Langganan");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Kata sandi").fill("rahasia-langganan-1");
  await page.getByRole("button", { name: "Daftar dan mulai" }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  await page.goto("/settings/billing");
  await expect(page.locator("[data-slot=card-title]").filter({ hasText: /^Paket Pro/ }).first()).toBeVisible();
  await expect(page.getByText("Masa uji coba").first()).toBeVisible();
  await expect(page.getByTestId("usage-outlets").first()).toContainText("1 / 3");
  await expect(page.getByTestId("billing-banner")).toHaveCount(0);

  // Trial ending soon: banner on every page.
  await setPeriodEnd(2);
  await page.goto("/dashboard");
  await expect(page.getByTestId("billing-banner").first()).toContainText("Uji coba gratis berakhir dalam 2 hari");

  // Expired: data visible, writes refused on the server.
  await setPeriodEnd(-1);
  await page.goto("/settings/outlets");
  await expect(page.getByTestId("billing-banner").first()).toContainText("Masa langganan berakhir");
  await page.getByRole("button", { name: "Tambah outlet" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nama outlet").fill("Cabang Terkunci");
  await dialog.getByRole("button", { name: "Simpan outlet" }).click();
  await expect(page.getByText(/Masa langganan berakhir. Data tetap aman/).last()).toBeVisible();

  // Forged webhook is rejected.
  const forged = await request.post("/api/webhooks/billing/xendit", { data: { id: "x" }, headers: { "x-callback-token": "salah" } });
  expect(forged.status()).toBe(401);

  // Pay Basic monthly through the (mock) gateway page.
  await page.goto("/settings/billing");
  await page.getByTestId("plan-basic").first().getByRole("button", { name: "Pilih paket Basic" }).click();
  await expect(page.getByRole("heading", { name: /Pembayaran uji KV-/ })).toBeVisible();
  await expect(page.getByText("Rp 99000")).toBeVisible();
  await page.getByRole("button", { name: "Bayar sekarang" }).click();
  await expect(page).toHaveURL(/\/settings\/billing\?invoice=/);
  await expect(page.locator("[data-slot=card-title]").filter({ hasText: /^Paket Basic/ }).first()).toBeVisible();
  await expect(page.getByText("Aktif", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Lunas").first()).toBeVisible();
  await expect(page.getByTestId("billing-banner")).toHaveCount(0);

  // Basic allows one outlet: the second is refused with an upgrade hint.
  await page.goto("/settings/outlets");
  await page.getByRole("button", { name: "Tambah outlet" }).click();
  await page.getByRole("dialog").getByLabel("Nama outlet").fill("Cabang Dua");
  await page.getByRole("dialog").getByRole("button", { name: "Simpan outlet" }).click();
  await expect(page.getByText(/Paket Basic maksimal 1 outlet aktif/).last()).toBeVisible();
});
