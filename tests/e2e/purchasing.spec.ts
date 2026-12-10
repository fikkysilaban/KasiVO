import { expect, test } from "@playwright/test";

/** Phase 3: supplier, purchase order, partial and full goods receipt. */
const tag = Date.now().toString(36);
test.use({ extraHTTPHeaders: { "x-forwarded-for": "10.20.30.41" } });

test("order from a supplier and receive the goods", async ({ page }) => {
  await page.goto("/register");
  await page.getByLabel("Nama usaha").fill(`Toko Grosir ${tag}`);
  await page.getByLabel("Nama outlet pertama").fill("Gudang");
  await page.getByLabel("Nama Anda").fill("Pemilik Grosir");
  await page.getByLabel("Email").fill(`grosir-${tag}@e2e.kasivo.local`);
  await page.getByLabel("Kata sandi").fill("rahasia-grosir-1");
  await page.getByRole("button", { name: "Daftar dan mulai" }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  await page.goto("/products/new");
  await page.getByLabel("Nama produk").fill("Minyak Goreng 1L");
  await page.getByLabel("Harga jual").fill("20000");
  await page.getByLabel("SKU", { exact: true }).fill("MGR-1L");
  await page.getByRole("button", { name: "Simpan produk" }).click();
  await expect(page).toHaveURL(/\/products\?saved=/);

  await page.goto("/suppliers/new");
  await page.getByLabel("Nama pemasok").fill("CV Sumber Rejeki");
  await page.getByLabel("Nomor HP/WA (opsional)").fill("081255556666");
  await page.getByRole("button", { name: "Simpan pemasok" }).click();
  await expect(page).toHaveURL(/\/suppliers\/[^/?]+/);
  await page.getByRole("link", { name: "Buat PO" }).click();
  await expect(page).toHaveURL(/\/purchase-orders\/new\?supplier=/);

  const picker = page.getByLabel("Cari atau scan produk").filter({ visible: true });
  await expect(async () => {
    await picker.fill("MGR-1L");
    await picker.press("Enter");
    await expect(page.getByLabel("Jumlah Minyak Goreng 1L")).toBeVisible({ timeout: 1000 });
  }).toPass();
  await page.getByLabel("Jumlah Minyak Goreng 1L").fill("24");
  await page.getByLabel("Harga beli Minyak Goreng 1L").fill("15.000");
  await expect(page.getByText("Rp 360.000").first()).toBeVisible();
  await page.getByRole("button", { name: "Simpan dan tandai dipesan" }).click();
  await expect(page).toHaveURL(/\/purchase-orders\/[^/]+$/);
  await expect(page.locator("[data-slot=badge]", { hasText: "Dipesan" }).filter({ visible: true })).toBeVisible();

  // Partial receipt: 12 arrive at a higher price
  await page.getByLabel("Diterima Minyak Goreng 1L", { exact: true }).fill("12");
  await page.getByLabel("Harga beli diterima Minyak Goreng 1L").fill("15500");
  await page.getByRole("button", { name: "Simpan penerimaan" }).click();
  await expect(page.getByText("Penerimaan sebagian dicatat")).toBeVisible();
  await expect(page.locator("[data-slot=badge]", { hasText: "Diterima sebagian" }).filter({ visible: true })).toBeVisible();
  await page.screenshot({ path: "test-results/po-partial.png", fullPage: true });

  // The rest
  await expect(page.getByLabel("Diterima Minyak Goreng 1L", { exact: true })).toHaveValue("12");
  await page.getByRole("button", { name: "Simpan penerimaan" }).click();
  await expect(page.getByText("Barang diterima. PO selesai.")).toBeVisible();
  await expect(page.locator("[data-slot=badge]", { hasText: "Selesai" }).filter({ visible: true })).toBeVisible();

  await page.goto("/inventory?q=minyak");
  await expect(page.getByRole("cell", { name: "24 pcs" })).toBeVisible();
});
