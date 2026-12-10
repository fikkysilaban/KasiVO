import { expect, test } from "@playwright/test";

/** Phase 3: supervisor PIN approves a cashier's over-limit discount at the POS. */
const tag = Date.now().toString(36);
test.use({ extraHTTPHeaders: { "x-forwarded-for": "10.20.30.42" } });

test("cashier gets a supervisor PIN for a big discount", async ({ page }) => {
  const cashier = { email: `kasir-pin-${tag}@e2e.kasivo.local`, password: "rahasia-kasir-9" };
  await page.goto("/register");
  await page.getByLabel("Nama usaha").fill(`Toko PIN ${tag}`);
  await page.getByLabel("Nama outlet pertama").fill("Pusat");
  await page.getByLabel("Nama Anda").fill("Pemilik PIN");
  await page.getByLabel("Email").fill(`pin-${tag}@e2e.kasivo.local`);
  await page.getByLabel("Kata sandi").fill("rahasia-pin-123");
  await page.getByRole("button", { name: "Daftar dan mulai" }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  // Owner sets their own PIN
  await page.goto("/profile");
  await page.getByLabel("Kata sandi akun").fill("rahasia-pin-123");
  await page.getByLabel("PIN baru (6 angka)").fill("482915");
  await page.getByLabel("Ulangi PIN").fill("482915");
  await page.getByRole("button", { name: "Simpan PIN" }).click();
  await expect(page.getByText("PIN Anda disimpan")).toBeVisible();

  await page.goto("/products/new");
  await page.getByLabel("Nama produk").fill("Kue Lapis");
  await page.getByLabel("Harga jual").fill("40000");
  await page.getByLabel("Lacak stok").uncheck();
  await page.getByRole("button", { name: "Simpan produk" }).click();
  await expect(page).toHaveURL(/\/products\?saved=/);

  await page.goto("/settings/users");
  await page.getByLabel("Nama", { exact: true }).fill("Sinta");
  await page.getByLabel("Email").fill(cashier.email);
  await page.getByLabel("Kata sandi awal").fill(cashier.password);
  await page.getByLabel("Jabatan (opsional)").fill("Kasir pagi");
  await page.getByRole("button", { name: "Tambah pengguna" }).click();
  await expect(page.getByText("Pengguna berhasil ditambahkan")).toBeVisible();
  await expect(page.getByText(/Kasir pagi/)).toBeVisible();

  await page.getByRole("button", { name: "Menu pengguna" }).click();
  await page.getByRole("menuitem", { name: "Keluar" }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.getByLabel("Email").fill(cashier.email);
  await page.getByLabel("Kata sandi").fill(cashier.password);
  await page.getByRole("button", { name: "Masuk" }).click();
  await expect(page).toHaveURL(/\/pos/);
  await page.getByLabel("Modal kas awal (Rp)").fill("0");
  await page.getByRole("button", { name: "Buka shift" }).click();

  const qtyBox = page.getByLabel("Jumlah Kue Lapis");
  await expect(async () => {
    if (await qtyBox.count()) return;
    await page.getByRole("region", { name: "Daftar produk" }).getByRole("button", { name: /^Kue Lapis/ }).click();
    await expect(qtyBox).toBeVisible({ timeout: 1000 });
  }).toPass();
  await page.getByRole("textbox", { name: "Diskon transaksi" }).fill("50");
  const pay = page.getByRole("button", { name: "Bayar Rp 20.000" });
  await expect(pay).toBeDisabled();
  await page.getByLabel(/Minta supervisor memasukkan PIN/).fill("111222");
  await pay.click();
  await page.getByRole("button", { name: "Uang pas" }).click();
  await page.getByRole("button", { name: "Selesaikan transaksi" }).click();
  await expect(page.getByText("PIN supervisor salah. Sisa 4 percobaan.")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByLabel(/Minta supervisor memasukkan PIN/).fill("482915");
  await page.getByRole("button", { name: "Bayar Rp 20.000" }).click();
  await page.getByRole("button", { name: "Uang pas" }).click();
  await page.getByRole("button", { name: "Selesaikan transaksi" }).click();
  await expect(page.getByText("Transaksi berhasil")).toBeVisible();
});
