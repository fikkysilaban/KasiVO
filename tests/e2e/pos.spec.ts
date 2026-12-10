import { expect, test } from "@playwright/test";

/** Phase 2 POS flow: open shift, scan, variants, discount, split payment, receipt, stock deducted. */
const tag = Date.now().toString(36);

test("sell with the POS and print a receipt", async ({ page, context }) => {
  await page.goto("/register");
  await page.getByLabel("Nama usaha").fill(`Kafe Kasir ${tag}`);
  await page.getByLabel("Nama outlet pertama").fill("Kafe Pusat");
  await page.getByLabel("Nama Anda").fill("Pemilik Kafe");
  await page.getByLabel("Email").fill(`kasir-${tag}@e2e.kasivo.local`);
  await page.getByLabel("Kata sandi").fill("rahasia-kasir-1");
  await page.getByRole("button", { name: "Daftar dan mulai" }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  // Products: one simple with barcode, one with variants
  await page.goto("/products/new");
  await page.getByLabel("Nama produk").fill("Kopi Susu Aren");
  await page.getByLabel("Harga jual").fill("18000");
  await page.getByLabel("Barcode (opsional)").fill("1111");
  await page.getByRole("button", { name: "Simpan produk" }).click();
  await expect(page).toHaveURL(/\/products\?saved=/);
  await page.goto("/products/new");
  await page.getByLabel("Nama produk").fill("Croissant");
  await page.getByRole("radio", { name: "Dengan varian" }).click();
  await page.getByLabel("Nilai (pisahkan dengan koma)").fill("Original, Coklat");
  await page.getByLabel("Harga jual Original").fill("20000");
  await page.getByLabel("Harga jual Coklat").fill("24000");
  await page.getByRole("button", { name: "Simpan produk" }).click();
  await expect(page).toHaveURL(/\/products\?saved=/);

  // Stock in
  await page.goto("/inventory/stock-in");
  const picker = page.getByLabel("Cari atau scan produk").filter({ visible: true });
  for (const code of ["1111", "Coklat"]) {
    await expect(async () => {
      await picker.fill(code);
      await picker.press("Enter");
      await expect(page.getByRole("row").filter({ visible: true })).toHaveCount(code === "1111" ? 2 : 3, { timeout: 1000 });
    }).toPass();
  }
  await page.getByLabel("Jumlah Kopi Susu Aren").fill("10");
  await page.getByLabel("Jumlah Croissant (Coklat)").fill("5");
  await page.getByRole("button", { name: "Simpan stok masuk" }).click();
  await expect(page.getByText("Stok masuk dicatat untuk 2 produk")).toBeVisible();

  // Open shift
  await page.goto("/pos");
  await page.getByLabel("Modal kas awal (Rp)").fill("200.000");
  await page.getByRole("button", { name: "Buka shift" }).click();
  const search = page.getByLabel("Cari produk atau scan barcode");
  await expect(search).toBeVisible();

  // Scan twice, pick a variant
  await expect(async () => {
    await search.fill("1111");
    await search.press("Enter");
    await expect(page.getByLabel("Jumlah Kopi Susu Aren")).toBeVisible({ timeout: 1000 });
  }).toPass();
  await search.fill("1111");
  await search.press("Enter");
  await expect(page.getByLabel("Jumlah Kopi Susu Aren")).toHaveValue("2");
  await page.getByRole("button", { name: /^Croissant/ }).click();
  await page.getByRole("button", { name: /Coklat/ }).click();
  await expect(page.getByRole("button", { name: "Bayar Rp 60.000" })).toBeVisible();

  // Order discount 10%
  await page.getByRole("textbox", { name: "Diskon transaksi" }).fill("10");
  await expect(page.getByRole("button", { name: "Bayar Rp 54.000" })).toBeVisible();
  await page.screenshot({ path: "test-results/pos-cart.png" });

  // Split: QRIS 20.000 + cash 50.000
  await page.getByRole("button", { name: "Bayar Rp 54.000" }).click();
  await page.getByRole("button", { name: "Bayar dengan metode lain (split)" }).click();
  await page.getByLabel("Nominal").fill("20000");
  await page.getByLabel("Uang diterima").fill("50.000");
  await expect(page.getByText("Kembalian")).toBeVisible();
  await page.screenshot({ path: "test-results/pos-payment.png" });
  await page.getByRole("button", { name: "Selesaikan transaksi" }).click();
  await expect(page.getByText("Transaksi berhasil")).toBeVisible();
  await expect(page.getByText(/INV\/OUT1\/\d{8}\/0001/)).toBeVisible();
  await expect(page.getByRole("status").getByText("Rp 16.000")).toBeVisible(); // change: 50.000 − (54.000 − 20.000)
  await page.screenshot({ path: "test-results/pos-success.png" });

  // Receipt (public link opens in a new tab)
  const [receipt] = await Promise.all([context.waitForEvent("page"), page.getByRole("button", { name: "Cetak struk" }).click()]);
  await receipt.waitForLoadState();
  await expect(receipt.getByText("TOTAL", { exact: true })).toBeVisible();
  await expect(receipt.getByText("Croissant (Coklat)")).toBeVisible();
  await receipt.getByRole("link", { name: "58 mm" }).click();
  await expect(receipt).toHaveURL(/w=58/);
  await receipt.screenshot({ path: "test-results/receipt-58.png", fullPage: true });

  // Stock deducted
  await page.goto("/inventory?q=kopi");
  await expect(page.getByRole("cell", { name: "8 pcs" })).toBeVisible();
});
