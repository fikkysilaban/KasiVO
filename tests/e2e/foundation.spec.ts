import { expect, test } from "@playwright/test";

/**
 * Phase 1 end-to-end flow against a running app (npm run build && npm start).
 * Registers a fresh business, checks the dashboard, adds a cashier, verifies
 * the cashier's restricted access, and checks the audit log.
 */
const tag = Date.now().toString(36);
const owner = { email: `owner-${tag}@e2e.kasivo.local`, password: "rahasia-owner-1" };
const cashier = { email: `kasir-${tag}@e2e.kasivo.local`, password: "rahasia-kasir-1" };

test("register, manage users, enforce permissions", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);

  await page.getByRole("link", { name: "Daftarkan usaha Anda" }).click();
  await page.getByLabel("Nama usaha").fill(`Toko E2E ${tag}`);
  await page.getByLabel("Nama outlet pertama").fill("Cabang Uji");
  await page.getByLabel("Nama Anda").fill("Pemilik Uji");
  await page.getByLabel("Email").fill(owner.email);
  await page.getByLabel("Kata sandi").fill(owner.password);
  await page.getByRole("button", { name: "Daftar dan mulai" }).click();

  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByRole("heading", { name: "Dasbor" })).toBeVisible();
  await expect(page.getByText("Belum ada penjualan")).toBeVisible();
  await expect(page.getByText("Rp 0").first()).toBeVisible();
  await page.screenshot({ path: "test-results/dashboard.png", fullPage: true });

  // Add a cashier limited to the first outlet
  await page.getByRole("link", { name: "Karyawan & Akses" }).click();
  await page.getByLabel("Nama", { exact: true }).fill("Kasir Uji");
  await page.getByLabel("Email").fill(cashier.email);
  await page.getByLabel("Kata sandi awal").fill(cashier.password);
  await page.getByRole("button", { name: "Tambah pengguna" }).click();
  await expect(page.getByText("Pengguna berhasil ditambahkan")).toBeVisible();
  await expect(page.getByRole("cell", { name: /^Kasir Uji/ })).toBeVisible();
  await page.screenshot({ path: "test-results/users.png", fullPage: true });

  // Store settings: enable PB1 10%
  await page.getByRole("link", { name: "Pengaturan Toko" }).click();
  await page.getByLabel("Perhitungan pajak").selectOption("EXCLUSIVE");
  await page.getByLabel("Jenis pajak").selectOption("PB1");
  await page.getByLabel("Tarif pajak (%)").fill("10");
  await page.getByRole("button", { name: "Simpan perubahan" }).click();
  await expect(page.getByText("Pengaturan toko disimpan")).toBeVisible();

  await page.getByRole("link", { name: "Log Aktivitas" }).click();
  await expect(page.getByRole("cell", { name: "Mendaftarkan usaha" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Menambah pengguna" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Mengubah pengaturan toko" })).toBeVisible();

  // Sign out
  await page.getByRole("button", { name: "Menu pengguna" }).click();
  await page.getByRole("menuitem", { name: "Keluar" }).click();
  await expect(page).toHaveURL(/\/login/);

  // Wrong password is rejected
  await page.getByLabel("Email").fill(cashier.email);
  await page.getByLabel("Kata sandi").fill("salah-salah");
  await page.getByRole("button", { name: "Masuk" }).click();
  await expect(page.getByText("Email atau kata sandi salah")).toBeVisible();

  // Cashier: no settings menu, settings pages forbidden
  await page.getByLabel("Kata sandi").fill(cashier.password);
  await page.getByRole("button", { name: "Masuk" }).click();
  // Cashiers land on the POS (shift must be opened first)
  await expect(page).toHaveURL(/\/pos/);
  await expect(page.getByRole("button", { name: "Buka shift" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Karyawan & Akses" })).toHaveCount(0);
  await page.goto("/settings/users");
  await expect(page.getByText("Anda tidak memiliki akses ke halaman ini")).toBeVisible();
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.screenshot({ path: "test-results/cashier-tablet.png", fullPage: true });
});
