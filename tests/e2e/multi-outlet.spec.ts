import { expect, test } from "@playwright/test";

/** Phase 4: add a second outlet, transfer stock to it, receive it there, compare outlets in reports. */
const tag = Date.now().toString(36);
test.use({ extraHTTPHeaders: { "x-forwarded-for": "10.20.30.45" } });

test("add an outlet and transfer stock to it", async ({ page }) => {
  await page.goto("/register");
  await page.getByLabel("Nama usaha").fill(`Toko Cabang ${tag}`);
  await page.getByLabel("Nama outlet pertama").fill("Pusat");
  await page.getByLabel("Nama Anda").fill("Pemilik Cabang");
  await page.getByLabel("Email").fill(`cabang-${tag}@e2e.kasivo.local`);
  await page.getByLabel("Kata sandi").fill("rahasia-cabang-1");
  await page.getByRole("button", { name: "Daftar dan mulai" }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  // Product with stock in Pusat, through the CSV import
  await page.goto("/products/import");
  await page.getByLabel("File produk").setInputFiles({ name: "p.csv", mimeType: "text/csv", buffer: Buffer.from("Nama produk;SKU;Harga jual;Stok awal\nKopi Bubuk 250g;KOPI-250;45000;30\n") });
  await page.getByRole("button", { name: "Impor produk" }).click();
  await expect(page.getByRole("status").getByText("Impor selesai: 1 produk baru, 0 produk diperbarui")).toBeVisible();

  // Second outlet
  await page.getByRole("link", { name: "Outlet", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Outlet" })).toBeVisible();
  await page.getByRole("button", { name: "Tambah outlet" }).click();
  await page.getByRole("dialog").getByLabel("Nama outlet").fill("Cabang Depok");
  await page.getByRole("dialog").getByLabel("Alamat").fill("Jl. Margonda Raya 1");
  await page.getByRole("button", { name: "Simpan outlet" }).click();
  await expect(page.getByText("Outlet ditambahkan")).toBeVisible();
  await expect(page.getByRole("cell", { name: "OUT2" })).toBeVisible();

  // Send 10 from Pusat
  await page.getByRole("link", { name: "Transfer Stok" }).click();
  await page.getByRole("link", { name: "Kirim stok" }).click();
  await page.getByPlaceholder(/Cari/).first().fill("KOPI-250");
  await page.getByPlaceholder(/Cari/).first().press("Enter");
  await page.getByLabel("Jumlah kirim Kopi Bubuk 250g").fill("10");
  await page.getByRole("button", { name: "Kirim stok" }).click();
  await expect(page).toHaveURL(/\/transfers\/[^/]+\?sent=1/);
  await expect(page.locator("[data-slot=badge]", { hasText: "Dalam pengiriman" })).toBeVisible();
  await expect(page.getByText(/^Menunggu diterima oleh Cabang Depok\./)).toBeVisible();

  // Switch to Cabang Depok and receive 9
  await page.getByRole("button", { name: /Pusat/ }).first().click();
  await page.getByRole("menuitem", { name: "Cabang Depok" }).click();
  await expect(page.getByRole("button", { name: /Cabang Depok/ }).first()).toBeVisible();
  await page.goto("/transfers");
  await expect(page.getByText("1 transfer menunggu diterima di Cabang Depok")).toBeVisible();
  await page.getByRole("link", { name: /^TRF\// }).click();
  await page.getByLabel("Diterima Kopi Bubuk 250g").fill("9");
  await page.getByLabel("Catatan penerimaan (opsional)").fill("1 bungkus sobek");
  await page.getByRole("button", { name: "Terima barang" }).click();
  await expect(page.getByText("Barang diterima dan stok outlet bertambah")).toBeVisible();
  await expect(page.getByText("Kurang 1")).toBeVisible();

  await page.goto("/inventory");
  await expect(page.getByRole("cell", { name: /^9 pcs/ })).toBeVisible();

  await page.goto("/dashboard");
  await expect(page.getByText("Semua outlet hari ini").first()).toBeVisible();
  await page.goto("/reports?tab=outlets");
  await expect(page.getByRole("cell", { name: "Cabang Depok" }).first()).toBeVisible();
  await page.screenshot({ path: "test-results/multi-outlet.png", fullPage: true });
});
