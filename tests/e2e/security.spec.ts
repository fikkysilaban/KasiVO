import { createHmac } from "node:crypto";
import { expect, test } from "@playwright/test";

/** Phase 4: custom role and two-step verification (TOTP). */
const tag = Date.now().toString(36);
test.use({ extraHTTPHeaders: { "x-forwarded-for": "10.20.30.46" } });

function base32(s: string) {
  const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const ch of s.replace(/=+$/, "").toUpperCase()) bits += abc.indexOf(ch).toString(2).padStart(5, "0");
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(Number.parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}
function totp(secret: string, offset = 0) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 1000 / 30) + offset));
  const h = createHmac("sha1", base32(secret)).update(counter).digest();
  const o = h[h.length - 1] & 0xf;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000)).padStart(6, "0");
}

test("create a custom role and turn on 2FA", async ({ page }) => {
  const email = `aman-${tag}@e2e.kasivo.local`;
  await page.goto("/register");
  await page.getByLabel("Nama usaha").fill(`Toko Aman ${tag}`);
  await page.getByLabel("Nama outlet pertama").fill("Pusat");
  await page.getByLabel("Nama Anda").fill("Pemilik Aman");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Kata sandi").fill("rahasia-aman-1");
  await page.getByRole("button", { name: "Daftar dan mulai" }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  // Custom role
  await page.getByRole("link", { name: "Peran & Izin" }).click();
  await page.getByRole("button", { name: "Salin peran Kasir" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nama peran").fill("Kasir Senior");
  await dialog.getByLabel("Membatalkan transaksi").check();
  await page.getByRole("button", { name: "Simpan peran" }).click();
  await expect(page.getByText("Peran dibuat")).toBeVisible();
  await expect(page.locator("[data-slot=card-title]", { hasText: "Kasir Senior" }).first()).toBeVisible();

  // 2FA
  await page.goto("/profile");
  await page.getByLabel("Kata sandi untuk mengaktifkan").fill("rahasia-aman-1");
  await page.getByRole("button", { name: "Aktifkan verifikasi 2 langkah" }).click();
  await expect(page.getByAltText("Kode QR verifikasi 2 langkah")).toBeVisible();
  const secret = (await page.locator("span.font-mono").first().textContent())!.trim();
  await page.getByLabel("Kode 6 digit").fill(totp(secret));
  await page.getByRole("button", { name: "Konfirmasi" }).click();
  await expect(page.getByText("Simpan kode cadangan ini sekarang")).toBeVisible();
  const backup = (await page.getByRole("list", { name: "Kode cadangan" }).locator("li").first().textContent())!.trim();
  await page.getByRole("button", { name: "Sudah saya simpan" }).click();
  await expect(page.locator("[data-slot=badge]", { hasText: "Aktif" }).first()).toBeVisible();

  // Sign in again: the code is required
  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Kata sandi").fill("rahasia-aman-1");
  await page.getByRole("button", { name: "Masuk" }).click();
  await expect(page).toHaveURL(/\/login\/verify/);
  await page.getByLabel("Kode 6 digit").fill("000000");
  await page.getByRole("button", { name: "Verifikasi" }).click();
  await expect(page.getByText("Kode salah atau sudah kedaluwarsa")).toBeVisible();
  await page.getByRole("button", { name: "HP hilang? Pakai kode cadangan" }).click();
  await page.getByLabel("Kode cadangan").fill(backup);
  await page.getByRole("button", { name: "Verifikasi" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
});
