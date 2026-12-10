import { expect, test } from "@playwright/test";

/** Phase 2 products flow: category, simple product, variant product, price change history. */
const tag = Date.now().toString(36);

test("manage categories and products with variants", async ({ page }) => {
  await page.goto("/register");
  await page.getByLabel("Nama usaha").fill(`Toko Produk ${tag}`);
  await page.getByLabel("Nama outlet pertama").fill("Pusat");
  await page.getByLabel("Nama Anda").fill("Pemilik Produk");
  await page.getByLabel("Email").fill(`produk-${tag}@e2e.kasivo.local`);
  await page.getByLabel("Kata sandi").fill("rahasia-produk-1");
  await page.getByRole("button", { name: "Daftar dan mulai" }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  await page.getByRole("link", { name: "Produk", exact: true }).first().click();
  await expect(page.getByText("Belum ada produk")).toBeVisible();

  await page.getByRole("link", { name: "Kategori" }).click();
  await page.getByLabel("Nama kategori baru").fill("Minuman");
  await page.getByRole("button", { name: "Tambah" }).click();
  await expect(page.getByText("Kategori ditambahkan")).toBeVisible();
  await expect(page.getByText("0 produk", { exact: true })).toBeVisible();

  // Simple product
  await page.goto("/products/new");
  await page.getByLabel("Nama produk").fill("Kopi Susu Aren");
  await page.getByLabel("Kategori").selectOption({ label: "Minuman" });
  await page.getByLabel("Satuan").selectOption("cup");
  await page.getByLabel("Harga jual").fill("18.000");
  await page.getByLabel("Harga beli / modal").fill("7500");
  await page.getByLabel("Batas stok minimum").fill("5");
  await page.getByRole("button", { name: "Simpan produk" }).click();
  await expect(page).toHaveURL(/\/products\?saved=/);
  await expect(page.getByRole("link", { name: "Kopi Susu Aren" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Rp 18.000" })).toBeVisible();

  // Validation keeps typed values
  await page.goto("/products/new");
  await page.getByLabel("Nama produk").fill("Kaos Polos");
  await page.getByRole("radio", { name: "Dengan varian" }).click();
  await page.getByLabel("Nilai (pisahkan dengan koma)").fill("S, M");
  await page.getByRole("button", { name: "Simpan produk" }).click();
  await expect(page.getByText("Periksa kembali isian Anda")).toBeVisible();
  await expect(page.getByLabel("Nama produk")).toHaveValue("Kaos Polos");

  await page.getByLabel("Harga jual S").fill("50000");
  await page.getByRole("button", { name: "samakan" }).first().click();
  await expect(page.getByLabel("Harga jual M")).toHaveValue("50000");
  await page.getByLabel("Harga beli S").fill("30000");
  await page.getByLabel("Harga beli M").fill("32000");
  await page.screenshot({ path: "test-results/product-variants.png", fullPage: true });
  await page.getByRole("button", { name: "Simpan produk" }).click();
  await expect(page).toHaveURL(/\/products\?saved=/);
  await expect(page.getByText("2 varian")).toBeVisible();
  await page.screenshot({ path: "test-results/products.png", fullPage: true });

  // Price change goes to history
  await page.getByRole("link", { name: "Kaos Polos" }).click();
  await expect(page.getByText("Unggah gambar belum aktif")).toBeVisible(); // no Blob store in local tests
  await page.getByLabel("Harga jual M").fill("55000");
  await page.getByRole("button", { name: "Simpan perubahan" }).click();
  await expect(page).toHaveURL(/\/products\?saved=/);
  await expect(page.getByRole("cell", { name: "Rp 50.000 – Rp 55.000" })).toBeVisible();
  await page.getByRole("link", { name: "Kaos Polos" }).click();
  await expect(page.getByRole("cell", { name: "Rp 50.000 → Rp 55.000" })).toBeVisible();

  // Search by name
  await page.goto("/products?q=kopi");
  await expect(page.getByRole("link", { name: "Kopi Susu Aren" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Kaos Polos" })).toHaveCount(0);

  await page.goto("/settings/audit-log");
  await expect(page.getByRole("cell", { name: "Mengubah harga produk" })).toBeVisible();
});
