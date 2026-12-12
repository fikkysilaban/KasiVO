"use client";
import { useActionState, useState } from "react";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { SubmitButton, TextField } from "@/components/shared/form-fields";
import { useActionToast } from "@/components/shared/action-toast";
import { formatRupiah } from "@/lib/money";
import { saveLoyaltySettingsAction } from "@/modules/loyalty/actions";

type Values = { loyaltyEnabled: boolean; loyaltyEarnPer: string; loyaltyPointValue: string; loyaltyMinRedeem: string };

export function LoyaltyForm({ defaults, canEdit }: { defaults: Values; canEdit: boolean }) {
  const [state, action] = useActionState(saveLoyaltySettingsAction, null);
  useActionToast(state);
  const [enabled, setEnabled] = useState(defaults.loyaltyEnabled);
  const [earn, setEarn] = useState(defaults.loyaltyEarnPer);
  const [value, setValue] = useState(defaults.loyaltyPointValue);
  const fe = state?.fieldErrors;
  const num = (v: string) => Number(v.replace(/\./g, "").replace(",", ".")) || 0;
  const back = num(earn) > 0 ? (num(value) / num(earn)) * 100 : 0;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Program poin pelanggan</CardTitle>
        <CardDescription>Pelanggan yang dipilih di kasir mendapat poin dari belanjanya dan bisa menukarnya sebagai potongan harga.</CardDescription>
      </CardHeader>
      <form action={action} noValidate>
        <fieldset disabled={!canEdit} className="contents">
          <CardContent className="grid gap-4">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" name="loyaltyEnabled" className="size-4 accent-primary" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
              Aktifkan program poin
            </label>
            <div className="grid gap-4 sm:grid-cols-3">
              <TextField label="Belanja per 1 poin (Rp)" name="loyaltyEarnPer" value={earn} onChange={(e) => setEarn(e.target.value)} inputMode="numeric" errors={fe?.loyaltyEarnPer} />
              <TextField label="Nilai 1 poin (Rp)" name="loyaltyPointValue" value={value} onChange={(e) => setValue(e.target.value)} inputMode="numeric" errors={fe?.loyaltyPointValue} />
              <TextField label="Minimal tukar (poin)" name="loyaltyMinRedeem" defaultValue={defaults.loyaltyMinRedeem} inputMode="numeric" errors={fe?.loyaltyMinRedeem} />
            </div>
            <p className="text-xs text-muted-foreground">
              Contoh: belanja {formatRupiah(num(earn) * 10)} mendapat 10 poin, senilai {formatRupiah(num(value) * 10)} saat ditukar
              ({back.toLocaleString("id-ID", { maximumFractionDigits: 2 })}% kembali ke pelanggan). Poin dihitung dari total yang dibayar, ditarik lagi jika transaksi dibatalkan atau direfund.
            </p>
          </CardContent>
          {canEdit && (
            <CardFooter className="mt-4 justify-end">
              <SubmitButton>Simpan pengaturan poin</SubmitButton>
            </CardFooter>
          )}
        </fieldset>
      </form>
    </Card>
  );
}
