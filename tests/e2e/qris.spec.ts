import { expect, test } from "@playwright/test";
import type { Server } from "node:http";
import { payQris, startXenditMock } from "./support/xendit-mock";

/** Phase 4: dynamic QRIS through the store's own (mock) Xendit account. App must run with XENDIT_API_BASE_URL=http://localhost:4010. */
const tag = Date.now().toString(36);
const TOKEN = `verif-${tag}-token`;
test.use({ extraHTTPHeaders: { "x-forwarded-for": "10.20.30.50" } });

let mock: Server;
test.beforeAll(async ({ baseURL }) => { mock = await startXenditMock(baseURL!); });
test.afterAll(() => { mock?.close(); });

test("connect the store's gateway and take a dynamic QRIS payment", async ({ page }) => {
  await page.goto("/register");
  await page.getByLabel("Nama usaha").fill(`Warung QR ${tag}`);
  await page.getByLabel("Nama outlet pertama").fill("Pusat");
  await page.getByLabel("Nama Anda").fill("Pemilik QR");
  await page.getByLabel("Email").fill(`qris-${tag}@e2e.kasivo.local`);
  await page.getByLabel("Kata sandi").fill("rahasia-qris-1");
  await page.getByRole("button", { name: "Daftar dan mulai" }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  await page.goto("/settings/payments");
  await expect(page.getByText("Belum tersambung")).toBeVisible();
  await page.getByLabel("Secret key Xendit").fill(`xnd_development_${"a1".repeat(16)}`);
  await page.getByLabel("Token verifikasi webhook").fill(TOKEN);
  await page.getByRole("button", { name: "Simpan & sambungkan" }).click();
  await expect(page.getByText("Tersambung", { exact: true })).toBeVisible();
  await expect(page.getByText("Mode uji coba")).toBeVisible();
  const webhookUrl = await page.getByLabel("URL webhook (tempel di Xendit)").inputValue();
  expect(webhookUrl).toMatch(/\/api\/webhooks\/qris\/[\w-]{20,}$/);

  await page.goto("/products/import");
  await page.getByLabel("File produk").setInputFiles({ name: "p.csv", mimeType: "text/csv", buffer: Buffer.from("Nama produk;SKU;Harga jual;Lacak stok\nEs Teh;ESTEH-1;8000;Tidak\n") });
  await page.getByRole("button", { name: "Impor produk" }).click();
  await expect(page.getByRole("status").getByText(/Impor selesai/)).toBeVisible();

  await page.goto("/pos");
  await page.getByLabel("Modal kas awal (Rp)").fill("0");
  await page.getByRole("button", { name: "Buka shift" }).click();
  const search = page.getByLabel("Cari produk atau scan barcode");
  await expect(async () => {
    await search.fill("ESTEH-1");
    await search.press("Enter");
    await expect(page.getByLabel("Jumlah Es Teh")).toBeVisible({ timeout: 1000 });
  }).toPass();
  await page.getByLabel("Jumlah Es Teh").fill("3");
  await page.getByRole("button", { name: "Bayar Rp 24.000" }).click();
  await page.getByRole("radio", { name: "QRIS" }).first().click();
  await expect(page.getByRole("button", { name: "Selesaikan transaksi" })).toBeDisabled();
  await page.getByRole("button", { name: /Tampilkan QRIS/ }).click();
  await expect(page.getByRole("img", { name: "QRIS Rp 24.000" })).toBeVisible();
  await expect(page.getByText(/Menunggu pembayaran/)).toBeVisible();

  // Forged webhook (wrong token) changes nothing.
  expect((await payQris(webhookUrl, "salah")).status).toBe(401);
  // Customer pays: the gateway calls the store's webhook, the POS sees it on its next check.
  expect((await payQris(webhookUrl, TOKEN)).status).toBe(200);
  await expect(page.getByText("QRIS Rp 24.000 sudah dibayar")).toBeVisible({ timeout: 10_000 });
  await page.getByRole("button", { name: "Selesaikan transaksi" }).click();
  await expect(page.getByText(/Transaksi berhasil|INV\//).first()).toBeVisible();

  await page.goto("/settings/payments");
  await expect(page.getByRole("cell", { name: /^INV\// })).toBeVisible();
  await page.screenshot({ path: "test-results/qris-settings.png", fullPage: true });
});
