"use client";
import { useActionState, useState } from "react";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { FieldError, SubmitButton, TextField, selectClass, textareaClass } from "@/components/shared/form-fields";
import { useActionToast } from "@/components/shared/action-toast";
import { updateStoreSettingsAction } from "@/modules/settings/actions";

type Defaults = Record<
  | "businessName" | "legalName" | "npwp" | "phone" | "outletName" | "outletAddress" | "outletPhone"
  | "timezone" | "taxMode" | "taxName" | "taxRate" | "serviceChargeRate" | "maxCashierDiscountPct" | "cashRoundingUnit" | "receiptHeader" | "receiptFooter",
  string
>;

export function StoreSettingsForm({ defaults, canEdit }: { defaults: Defaults; canEdit: boolean }) {
  const [state, action] = useActionState(updateStoreSettingsAction, null);
  const [taxMode, setTaxMode] = useState(defaults.taxMode);
  useActionToast(state);
  const fe = state?.fieldErrors;

  return (
    <form action={action} className="grid gap-6" noValidate>
      <fieldset disabled={!canEdit} className="grid gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Profil usaha</CardTitle>
            <CardDescription>Tampil di struk dan laporan.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <TextField label="Nama usaha" name="businessName" defaultValue={defaults.businessName} errors={fe?.businessName} required />
            <TextField label="Nama badan usaha (opsional)" name="legalName" defaultValue={defaults.legalName} errors={fe?.legalName} />
            <TextField label="NPWP (opsional)" name="npwp" defaultValue={defaults.npwp} errors={fe?.npwp} inputMode="numeric" />
            <TextField label="Telepon usaha (opsional)" name="phone" defaultValue={defaults.phone} errors={fe?.phone} inputMode="tel" />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Outlet aktif</CardTitle>
            <CardDescription>Pengaturan ini hanya berlaku untuk outlet yang sedang dipilih.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <TextField label="Nama outlet" name="outletName" defaultValue={defaults.outletName} errors={fe?.outletName} required />
            <TextField label="Telepon outlet (opsional)" name="outletPhone" defaultValue={defaults.outletPhone} errors={fe?.outletPhone} inputMode="tel" />
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="f-outletAddress">Alamat (opsional)</Label>
              <textarea id="f-outletAddress" name="outletAddress" defaultValue={defaults.outletAddress} className={textareaClass} maxLength={500} />
              <FieldError errors={fe?.outletAddress} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="f-timezone">Zona waktu</Label>
              <select id="f-timezone" name="timezone" defaultValue={defaults.timezone} className={selectClass}>
                <option value="Asia/Jakarta">WIB (Asia/Jakarta)</option>
                <option value="Asia/Makassar">WITA (Asia/Makassar)</option>
                <option value="Asia/Jayapura">WIT (Asia/Jayapura)</option>
              </select>
              <FieldError errors={fe?.timezone} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Pajak & biaya layanan</CardTitle>
            <CardDescription>Nonaktif secara bawaan. Aktifkan jika usaha Anda memungut PPN atau PB1.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="f-taxMode">Perhitungan pajak</Label>
              <select id="f-taxMode" name="taxMode" value={taxMode} onChange={(e) => setTaxMode(e.target.value)} className={selectClass}>
                <option value="NONE">Tanpa pajak</option>
                <option value="EXCLUSIVE">Belum termasuk harga (ditambahkan saat bayar)</option>
                <option value="INCLUSIVE">Sudah termasuk dalam harga</option>
              </select>
            </div>
            {taxMode !== "NONE" && (
              <>
                <div className="grid gap-1.5">
                  <Label htmlFor="f-taxName">Jenis pajak</Label>
                  <select id="f-taxName" name="taxName" defaultValue={defaults.taxName} className={selectClass}>
                    <option value="PPN">PPN</option>
                    <option value="PB1">PB1 (pajak restoran)</option>
                  </select>
                </div>
                <TextField label="Tarif pajak (%)" name="taxRate" type="number" step="0.01" min="0" max="100" defaultValue={defaults.taxRate} errors={fe?.taxRate} />
              </>
            )}
            {taxMode === "NONE" && <input type="hidden" name="taxRate" value="0" />}
            <TextField label="Biaya layanan (%)" name="serviceChargeRate" type="number" step="0.01" min="0" max="100" defaultValue={defaults.serviceChargeRate} errors={fe?.serviceChargeRate} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Kasir</CardTitle>
            <CardDescription>Berlaku untuk semua outlet.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <TextField label="Batas diskon kasir (%)" name="maxCashierDiscountPct" type="number" step="0.01" min="0" max="100" defaultValue={defaults.maxCashierDiscountPct} errors={fe?.maxCashierDiscountPct}
              hint="Total diskon per transaksi untuk peran tanpa izin diskon tanpa batas" />
            <div className="grid gap-1.5">
              <Label htmlFor="f-cashRoundingUnit">Pembulatan pembayaran tunai</Label>
              <select id="f-cashRoundingUnit" name="cashRoundingUnit" defaultValue={defaults.cashRoundingUnit} className={selectClass}>
                <option value="0">Tidak dibulatkan</option>
                <option value="100">Ke Rp 100 terdekat</option>
                <option value="500">Ke Rp 500 terdekat</option>
                <option value="1000">Ke Rp 1.000 terdekat</option>
              </select>
              <p className="text-xs text-muted-foreground">Hanya untuk transaksi yang dibayar penuh tunai; selisihnya tercatat di transaksi.</p>
              <FieldError errors={fe?.cashRoundingUnit} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Struk</CardTitle>
            <CardDescription>Teks tambahan di bagian atas dan bawah struk.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="f-receiptHeader">Header struk</Label>
              <textarea id="f-receiptHeader" name="receiptHeader" defaultValue={defaults.receiptHeader} className={textareaClass} maxLength={500} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="f-receiptFooter">Footer struk</Label>
              <textarea id="f-receiptFooter" name="receiptFooter" defaultValue={defaults.receiptFooter} placeholder="Terima kasih atas kunjungan Anda" className={textareaClass} maxLength={500} />
            </div>
          </CardContent>
          {canEdit && (
            <CardFooter className="justify-end border-t pt-4">
              <SubmitButton>Simpan perubahan</SubmitButton>
            </CardFooter>
          )}
        </Card>
      </fieldset>
    </form>
  );
}
