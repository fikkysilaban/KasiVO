import { expect, test } from "@playwright/test";

/** Phase 4: loyalty points earned at the POS, then redeemed as a discount. */
const tag = Date.now().toString(36);
test.use({ extraHTTPHeaders: { "x-forwarded-for": "10.20.30.47" } });

test("earn and redeem loyalty points", async ({ page }) => {
  await page.goto("/register");
  await page.getByLabel("Nama usaha").fill(`Kopi Poin ${tag}`);
  await page.getByLabel("Nama outlet pertama").fill("Pusat");
  await page.getByLabel("Nama Anda").fill("Pemilik Poin");
  await page.getByLabel("Email").fill(`poin-${tag}@e2e.kasivo.local`);
  await page.getByLabel("Kata sandi").fill("rahasia-poin-1");
  await page.getByRole("button", { name: "Daftar dan mulai" }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  await page.goto("/settings/store");
  await page.getByLabel("Aktifkan program poin").check();
  await page.getByLabel("Belanja per 1 poin (Rp)").fill("10000");
  await page.getByLabel("Nilai 1 poin (Rp)").fill("500");
  await page.getByLabel("Minimal tukar (poin)").fill("5");
  await page.getByRole("button", { name: "Simpan pengaturan poin" }).click();
  await expect(page.getByText("Pengaturan poin disimpan")).toBeVisible();

  await page.goto("/products/import");
  await page.getByLabel("File produk").setInputFiles({ name: "p.csv", mimeType: "text/csv", buffer: Buffer.from("Nama produk;SKU;Harga jual;Lacak stok\nPaket Kopi;PAKET-1;50000;Tidak\n") });
  await page.getByRole("button", { name: "Impor produk" }).click();
  await expect(page.getByRole("status").getByText(/Impor selesai/)).toBeVisible();

  await page.goto("/pos");
  await page.getByLabel("Modal kas awal (Rp)").fill("0");
  await page.getByRole("button", { name: "Buka shift" }).click();
  const search = page.getByLabel("Cari produk atau scan barcode");
  await expect(async () => {
    await search.fill("PAKET-1");
    await search.press("Enter");
    await expect(page.getByLabel("Jumlah Paket Kopi")).toBeVisible({ timeout: 1000 });
  }).toPass();
  await page.getByRole("button", { name: "Pilih pelanggan (opsional)" }).click();
  await page.getByLabel("Cari pelanggan").fill("Rina");
  await page.getByRole("button", { name: "Pelanggan baru" }).click();
  await page.getByRole("button", { name: "Simpan pelanggan" }).click();
  await expect(page.getByTestId("pos-customer")).toHaveText("Rina");
  await page.getByLabel("Jumlah Paket Kopi").fill("2");
  await page.getByRole("button", { name: "Bayar Rp 100.000" }).click();
  await page.getByRole("button", { name: "Selesaikan transaksi" }).click();
  await expect(page.getByText("Pelanggan dapat 10 poin.")).toBeVisible();

  // Second sale: redeem 10 points = Rp 5.000
  await search.fill("PAKET-1");
  await search.press("Enter");
  await page.getByRole("button", { name: "Pilih pelanggan (opsional)" }).click();
  await page.getByLabel("Cari pelanggan").fill("Rina");
  await page.getByRole("button", { name: /^Rina/ }).click();
  await page.getByRole("button", { name: "Bayar Rp 50.000" }).click();
  await expect(page.getByText(/Saldo 10 poin/)).toBeVisible();
  await page.getByLabel("Tukar poin Rina").fill("10");
  await expect(page.getByText("Tukar 10 poin", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Selesaikan transaksi" }).click();
  await expect(page.getByText("Tukar 10 poin. Pelanggan dapat 4 poin.")).toBeVisible();

  await page.goto("/customers?q=Rina");
  await page.getByRole("link", { name: "Rina" }).click();
  await expect(page.getByText("4 poin", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("cell", { name: "Tukar poin" })).toBeVisible();
  await page.screenshot({ path: "test-results/loyalty-customer.png", fullPage: true });
});
