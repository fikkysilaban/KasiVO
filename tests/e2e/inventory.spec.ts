import { expect, test, type Page } from "@playwright/test";

/** Phase 2 inventory flow: stock in (with cost), stock out guard, stock count, history. */
const tag = Date.now().toString(36);

/** Clicks an inventory tab and retries if a pending refresh swallowed the navigation. */
async function openTab(page: Page, name: string, url: RegExp) {
  await expect(async () => {
    if (!url.test(page.url())) await page.getByRole("link", { name, exact: true }).filter({ visible: true }).first().click();
    await expect(page).toHaveURL(url, { timeout: 2000 });
  }).toPass();
  await page.waitForLoadState("networkidle");
}

test("stock in, stock out, stock count and history", async ({ page }) => {
  await page.goto("/register");
  await page.getByLabel("Nama usaha").fill(`Toko Stok ${tag}`);
  await page.getByLabel("Nama outlet pertama").fill("Gudang");
  await page.getByLabel("Nama Anda").fill("Pemilik Stok");
  await page.getByLabel("Email").fill(`stok-${tag}@e2e.kasivo.local`);
  await page.getByLabel("Kata sandi").fill("rahasia-stok-1");
  await page.getByRole("button", { name: "Daftar dan mulai" }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  await page.goto("/products/new");
  await page.getByLabel("Nama produk").fill("Beras Pandan 5kg");
  await page.getByLabel("Harga jual").fill("78000");
  await page.getByRole("textbox", { name: "SKU" }).fill("BRS-5");
  await page.getByLabel("Barcode (opsional)").fill("8991234567890");
  await page.getByLabel("Batas stok minimum").fill("5");
  await page.getByRole("button", { name: "Simpan produk" }).click();
  await expect(page).toHaveURL(/\/products\?saved=/);

  await page.getByRole("link", { name: "Inventori" }).first().click();
  await expect(page.getByText("Habis", { exact: true })).toBeVisible();

  // Stock in by scanning the barcode
  await openTab(page, "Stok masuk", /\/inventory\/stock-in/);
  // Next keeps visited pages mounted but hidden, so always target the visible element.
  const picker = page.getByLabel("Cari atau scan produk").filter({ visible: true });
  // Retry until the client component has hydrated and picks up the scan.
  await expect(async () => {
    if (await page.getByLabel("Jumlah Beras Pandan 5kg").filter({ visible: true }).isVisible()) return;
    await picker.fill("8991234567890");
    await picker.press("Enter");
    await expect(page.getByLabel("Jumlah Beras Pandan 5kg").filter({ visible: true })).toBeVisible({ timeout: 1000 });
  }).toPass();
  await page.getByLabel("Jumlah Beras Pandan 5kg").filter({ visible: true }).fill("20");
  await page.getByLabel("Harga beli Beras Pandan 5kg").fill("65.000");
  await page.getByRole("button", { name: "Simpan stok masuk" }).click();
  await expect(page.getByText("Stok masuk dicatat untuk 1 produk")).toBeVisible();

  // Stock out more than available is refused
  await openTab(page, "Stok keluar", /\/inventory\/stock-out/);
  await expect(async () => {
    if (await page.getByLabel("Jumlah Beras Pandan 5kg").filter({ visible: true }).isVisible()) return;
    await picker.fill("beras");
    await page.getByRole("option").filter({ visible: true }).first().click({ timeout: 1000 });
    await expect(page.getByLabel("Jumlah Beras Pandan 5kg").filter({ visible: true })).toBeVisible({ timeout: 1000 });
  }).toPass();
  await page.getByLabel("Jumlah Beras Pandan 5kg").filter({ visible: true }).fill("25");
  await page.getByLabel("Alasan").selectOption("DAMAGED");
  await page.getByRole("button", { name: "Simpan stok keluar" }).click();
  await expect(page.getByText(/tidak cukup/)).toBeVisible();
  await page.getByLabel("Jumlah Beras Pandan 5kg").filter({ visible: true }).fill("2");
  await page.getByRole("button", { name: "Simpan stok keluar" }).click();
  await expect(page.getByText("Stok keluar dicatat untuk 1 produk")).toBeVisible();

  // Stock count: counted 17 (system 18)
  await openTab(page, "Stok opname", /\/inventory\/opname$/);
  await page.getByRole("link", { name: "Mulai stok opname" }).filter({ visible: true }).first().click();
  await page.getByLabel("Hasil hitung Beras Pandan 5kg").fill("17");
  await expect(page.getByRole("cell", { name: "-1", exact: true })).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Posting stok opname" }).click();
  await expect(page.getByRole("heading", { name: /Stok Opname ADJ\// })).toBeVisible();
  await page.screenshot({ path: "test-results/opname.png", fullPage: true });

  await openTab(page, "Stok", /\/inventory$/);
  await expect(page.getByRole("cell", { name: "17 pcs" })).toBeVisible();
  await expect(page.getByText("Aman", { exact: true })).toBeVisible();
  await page.screenshot({ path: "test-results/inventory.png", fullPage: true });

  await openTab(page, "Riwayat", /\/inventory\/movements/);
  await expect(page.getByRole("cell", { name: "Stok opname", exact: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: /^Stok keluar/ })).toBeVisible();
  await expect(page.getByRole("cell", { name: /^Stok masuk/ })).toBeVisible();
  await page.screenshot({ path: "test-results/movements.png", fullPage: true });
});
