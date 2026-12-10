"use client";
import { useActionState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { FieldError, SubmitButton, TextField, textareaClass } from "@/components/shared/form-fields";
import { useActionToast } from "@/components/shared/action-toast";
import { saveSupplierAction } from "@/modules/purchasing/actions";

type Value = { id?: string; name: string; contactName: string; phone: string; email: string; address: string; npwp: string; note: string };

export function SupplierForm({ initial }: { initial: Value }) {
  const [state, action] = useActionState(saveSupplierAction, null);
  useActionToast(state);
  const fe = state?.fieldErrors;
  return (
    <Card>
      <CardHeader><CardTitle>{initial.id ? "Data pemasok" : "Pemasok baru"}</CardTitle></CardHeader>
      <form action={action} noValidate>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          {initial.id && <input type="hidden" name="id" value={initial.id} />}
          <TextField label="Nama pemasok" name="name" defaultValue={initial.name} errors={fe?.name} placeholder="Contoh: CV Sumber Rejeki" />
          <TextField label="Nama kontak (opsional)" name="contactName" defaultValue={initial.contactName} errors={fe?.contactName} />
          <TextField label="Nomor HP/WA (opsional)" name="phone" inputMode="tel" defaultValue={initial.phone} placeholder="0812..." errors={fe?.phone} />
          <TextField label="Email (opsional)" name="email" type="email" defaultValue={initial.email} errors={fe?.email} />
          <TextField label="NPWP (opsional)" name="npwp" defaultValue={initial.npwp} errors={fe?.npwp} />
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="f-address">Alamat (opsional)</Label>
            <textarea id="f-address" name="address" defaultValue={initial.address} className={textareaClass} maxLength={500} />
            <FieldError errors={fe?.address} />
          </div>
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="f-note">Catatan (opsional)</Label>
            <textarea id="f-note" name="note" defaultValue={initial.note} className={textareaClass} maxLength={500} placeholder="Contoh: kirim tiap Senin, tempo 14 hari" />
          </div>
        </CardContent>
        <CardFooter className="mt-6 justify-end gap-2">
          {!initial.id && <Button type="button" variant="outline" asChild><Link href="/suppliers">Batal</Link></Button>}
          <SubmitButton>{initial.id ? "Simpan perubahan" : "Simpan pemasok"}</SubmitButton>
        </CardFooter>
      </form>
    </Card>
  );
}
