import { expect, test } from "@playwright/test";

/** Phase 3: pay later (kasbon) from the POS, then settle from the Piutang page. */
const tag = Date.now().toString(36);
// Sign-up is rate limited per IP (5/min). Give this spec its own client IP so the full suite fits in one minute.
test.use({ extraHTTPHeaders: { "x-forwarded-for": "10.20.30.40" } });

test("sell on credit and settle the receivable", async ({ page }) => {
  await page.goto("/register");
  await page.getByLabel("Nama usaha").fill(`Warung Kasbon ${tag}`);
  await page.getByLabel("Nama outlet pertama").fill("Pusat");
  await page.getByLabel("Nama Anda").fill("Pemilik Warung");
  await page.getByLabel("Email").fill(`kasbon-${tag}@e2e.kasivo.local`);
  await page.getByLabel("Kata sandi").fill("rahasia-kasbon-1");
  await page.getByRole("button", { name: "Daftar dan mulai" }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  await page.goto("/products/new");
  await page.getByLabel("Nama produk").fill("Beras 5kg");
  await page.getByLabel("Harga jual").fill("75000");
  await page.getByLabel("Lacak stok").uncheck();
  await page.getByRole("button", { name: "Simpan produk" }).click();
  await expect(page).toHaveURL(/\/products\?saved=/);

  await page.goto("/customers/new");
  await page.getByLabel("Nama", { exact: true }).fill("Bu Rina");
  await page.getByLabel("Nomor HP").fill("081377778888");
  await page.getByRole("button", { name: "Simpan pelanggan" }).click();
  await expect(page).toHaveURL(/\/customers\/[^/]+$/);

  await page.goto("/pos");
  await page.getByLabel("Modal kas awal (Rp)").fill("50000");
  await page.getByRole("button", { name: "Buka shift" }).click();
  const qtyBox = page.getByLabel("Jumlah Beras 5kg");
  await expect(async () => {
    if (await qtyBox.count()) return;
    await page.getByRole("region", { name: "Daftar produk" }).getByRole("button", { name: /^Beras 5kg/ }).click();
    await expect(qtyBox).toBeVisible({ timeout: 1000 });
  }).toPass();
  await page.getByRole("button", { name: "Pilih pelanggan (opsional)" }).click();
  await page.getByLabel("Cari pelanggan").fill("rina");
  await page.getByRole("button", { name: /Bu Rina/ }).click();
  await expect(page.getByTestId("pos-customer")).toHaveText("Bu Rina");

  await page.getByRole("button", { name: "Bayar Rp 75.000" }).click();
  await page.getByLabel("Bayar nanti (kasbon)").check();
  await page.getByLabel("Uang muka tunai (opsional)").fill("25000");
  await expect(page.getByText("Rp 50.000")).toBeVisible();
  await page.screenshot({ path: "test-results/pos-paylater.png" });
  await page.getByRole("button", { name: "Selesaikan transaksi" }).click();
  await expect(page.getByText("Transaksi berhasil")).toBeVisible();
  await expect(page.getByRole("status").getByText("Rp 50.000")).toBeVisible();

  await page.goto("/receivables");
  await expect(page.getByRole("cell", { name: "Rp 50.000" })).toBeVisible();
  await page.getByRole("button", { name: "Terima pembayaran" }).click();
  await page.getByLabel("Nominal dibayar").fill("20000");
  await page.getByRole("button", { name: "Simpan pembayaran" }).click();
  await expect(page.getByText("Pembayaran Rp 20.000 dicatat. Sisa Rp 30.000")).toBeVisible();
  await expect(page.getByRole("cell", { name: "Rp 30.000" })).toBeVisible();
  await page.screenshot({ path: "test-results/receivables.png", fullPage: true });

  await page.getByRole("button", { name: "Terima pembayaran" }).click();
  await page.getByRole("radio", { name: "QRIS" }).click();
  await page.getByRole("button", { name: "Lunasi Rp 30.000" }).click();
  await page.getByRole("button", { name: "Simpan pembayaran" }).click();
  await expect(page.getByText("Lunas.", { exact: false })).toBeVisible();
  await expect(page.getByText("Tidak ada piutang")).toBeVisible();

  // Shift: 50.000 + DP 25.000 + pelunasan tunai 20.000 = 95.000
  await page.goto("/shifts");
  await expect(page.getByText("Rp 95.000")).toBeVisible();
});
