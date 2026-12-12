import { expect, test } from "@playwright/test";

/** Phase 4: barcode label printing. */
const tag = Date.now().toString(36);
test.use({ extraHTTPHeaders: { "x-forwarded-for": "10.20.30.48" } });

test("print barcode labels", async ({ page, context }) => {
  await page.goto("/register");
  await page.getByLabel("Nama usaha").fill(`Toko Label ${tag}`);
  await page.getByLabel("Nama outlet pertama").fill("Pusat");
  await page.getByLabel("Nama Anda").fill("Pemilik Label");
  await page.getByLabel("Email").fill(`label-${tag}@e2e.kasivo.local`);
  await page.getByLabel("Kata sandi").fill("rahasia-label-1");
  await page.getByRole("button", { name: "Daftar dan mulai" }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  await page.goto("/products/import");
  await page.getByLabel("File produk").setInputFiles({ name: "p.csv", mimeType: "text/csv",
    buffer: Buffer.from("Nama produk;SKU;Barcode;Harga jual;Stok awal\nSabun Mandi;SABUN-1;4006381333931;4500;3\nSampo Sachet;SAMPO-1;;1000;0\n") });
  await page.getByRole("button", { name: "Impor produk" }).click();
  await expect(page.getByRole("status").getByText(/Impor selesai: 2 produk baru/)).toBeVisible();

  await page.goto("/products");
  await page.getByRole("link", { name: "Label" }).click();
  const picker = page.getByPlaceholder(/Cari nama atau SKU/);
  for (const code of ["SABUN-1", "SAMPO-1"]) {
    await picker.fill(code);
    await picker.press("Enter");
  }
  await expect(page.getByLabel("Jumlah label Sabun Mandi")).toHaveValue("3");
  await page.getByLabel("Jumlah label Sampo Sachet").fill("2");
  await expect(page.getByText("5 label")).toBeVisible();
  await page.getByLabel("Ukuran label").selectOption("a4-3x8");
  const [print] = await Promise.all([context.waitForEvent("page"), page.getByRole("button", { name: "Cetak label" }).click()]);
  await print.waitForLoadState();
  await expect(print.getByText("5 label ·")).toBeVisible();
  await expect(print.locator(".label svg")).toHaveCount(5);
  await expect(print.getByText("Rp 4.500")).toHaveCount(3);
  await print.screenshot({ path: "test-results/labels.png" });
});
