import { expect, test } from "@playwright/test";

/** Phase 3 extras: product import/export, low-stock notification, dashboard comparison. */
const tag = Date.now().toString(36);
test.use({ extraHTTPHeaders: { "x-forwarded-for": "10.20.30.44" } });

test("import products from CSV, export them, see the low-stock notice", async ({ page }) => {
  await page.goto("/register");
  await page.getByLabel("Nama usaha").fill(`Toko Impor ${tag}`);
  await page.getByLabel("Nama outlet pertama").fill("Pusat");
  await page.getByLabel("Nama Anda").fill("Pemilik Impor");
  await page.getByLabel("Email").fill(`impor-${tag}@e2e.kasivo.local`);
  await page.getByLabel("Kata sandi").fill("rahasia-impor-1");
  await page.getByRole("button", { name: "Daftar dan mulai" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByText("Pendapatan hari ini")).toBeVisible();
  await expect(page.getByRole("button", { name: "Notifikasi", exact: true })).toBeVisible();

  await page.goto("/products");
  await page.getByRole("link", { name: "Impor" }).click();
  await expect(page.getByRole("heading", { name: "Impor Produk" })).toBeVisible();
  const tpl = page.waitForEvent("download");
  await page.getByRole("link", { name: "Unduh templat Excel" }).click();
  expect((await tpl).suggestedFilename()).toBe("KasiVO-templat-impor-produk.xlsx");

  // A bad row blocks the whole file
  await page.getByLabel("File produk").setInputFiles({ name: "salah.csv", mimeType: "text/csv", buffer: Buffer.from("Nama produk;Harga jual\nTeh Manis;abc\n") });
  await page.getByRole("button", { name: "Impor produk" }).click();
  await expect(page.getByText('Baris 2: Harga jual "abc" tidak valid')).toBeVisible();

  const good = "Nama produk;SKU;Kategori;Satuan;Harga jual;Harga beli;Stok awal;Batas minimum\nBeras Premium 5kg;BRS-5;Sembako;pcs;75.000;68000;2;5\nTeh Manis;;Minuman;cup;5000;;;\n";
  await page.getByLabel("File produk").setInputFiles({ name: "produk.csv", mimeType: "text/csv", buffer: Buffer.from(good) });
  await page.getByRole("button", { name: "Impor produk" }).click();
  await expect(page.getByRole("status").getByText("Impor selesai: 2 produk baru, 0 produk diperbarui")).toBeVisible();

  await page.getByRole("link", { name: "Lihat daftar produk" }).click();
  await expect(page.getByRole("link", { name: "Beras Premium 5kg" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Rp 75.000" })).toBeVisible();

  const exp = page.waitForEvent("download");
  await page.getByRole("link", { name: "Ekspor" }).click();
  expect((await exp).suggestedFilename()).toMatch(/^KasiVO-produk-\d{4}-\d{2}-\d{2}\.xlsx$/);

  await page.reload();
  await page.getByRole("button", { name: "Notifikasi (1)" }).click();
  await expect(page.getByText("1 produk stok menipis")).toBeVisible();
  await page.screenshot({ path: "test-results/transfer.png" });
});
