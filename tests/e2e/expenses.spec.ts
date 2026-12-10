import { expect, test } from "@playwright/test";

/** Phase 3: record and edit an operating expense. */
const tag = Date.now().toString(36);
test.use({ extraHTTPHeaders: { "x-forwarded-for": "10.20.30.43" } });

test("record an operating expense", async ({ page }) => {
  await page.goto("/register");
  await page.getByLabel("Nama usaha").fill(`Toko Biaya ${tag}`);
  await page.getByLabel("Nama outlet pertama").fill("Pusat");
  await page.getByLabel("Nama Anda").fill("Pemilik Biaya");
  await page.getByLabel("Email").fill(`biaya-${tag}@e2e.kasivo.local`);
  await page.getByLabel("Kata sandi").fill("rahasia-biaya-1");
  await page.getByRole("button", { name: "Daftar dan mulai" }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  await page.getByRole("link", { name: "Biaya Operasional" }).click();
  await expect(page.getByText("Belum ada biaya di periode ini")).toBeVisible();
  await page.getByRole("button", { name: "Catat biaya" }).click();
  await page.getByLabel("Nominal (Rp)").fill("350.000");
  await page.getByRole("dialog").getByLabel("Kategori").selectOption({ label: "Listrik & air" });
  await page.getByLabel("Keterangan").fill("Token listrik Desember");
  await page.getByRole("button", { name: "Simpan biaya" }).click();
  await expect(page.getByText("Biaya dicatat")).toBeVisible();
  await expect(page.getByRole("cell", { name: /^Token listrik Desember/ })).toBeVisible();
  await expect(page.getByText("Rp 350.000").first()).toBeVisible();

  await page.getByRole("button", { name: "Ubah Token listrik Desember" }).click();
  await page.getByLabel("Nominal (Rp)").fill("400000");
  await page.getByRole("button", { name: "Simpan perubahan" }).click();
  await expect(page.getByText("Biaya diperbarui")).toBeVisible();
  await expect(page.getByRole("cell", { name: "Rp 400.000" })).toBeVisible();
  await page.screenshot({ path: "test-results/expenses.png", fullPage: true });
});
