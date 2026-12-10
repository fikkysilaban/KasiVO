"use client";
import { useActionState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { FieldError, SubmitButton, TextField, textareaClass } from "@/components/shared/form-fields";
import { useActionToast } from "@/components/shared/action-toast";
import { saveCustomerAction } from "@/modules/customers/actions";

type Value = { id?: string; name: string; phone: string; email: string; address: string; note: string };

export function CustomerForm({ initial, canEdit = true }: { initial: Value; canEdit?: boolean }) {
  const [state, action] = useActionState(saveCustomerAction, null);
  useActionToast(state);
  const fe = state?.fieldErrors;
  return (
    <Card>
      <CardHeader><CardTitle>{initial.id ? "Data pelanggan" : "Pelanggan baru"}</CardTitle></CardHeader>
      <form action={action} noValidate>
        <fieldset disabled={!canEdit}>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            {initial.id && <input type="hidden" name="id" value={initial.id} />}
            <TextField label="Nama" name="name" defaultValue={initial.name} errors={fe?.name} />
            <TextField label="Nomor HP" name="phone" inputMode="tel" defaultValue={initial.phone} placeholder="0812..." errors={fe?.phone} hint="Unik per usaha, dipakai untuk mencari di kasir" />
            <TextField label="Email (opsional)" name="email" type="email" defaultValue={initial.email} errors={fe?.email} />
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="f-address">Alamat (opsional)</Label>
              <textarea id="f-address" name="address" defaultValue={initial.address} className={textareaClass} maxLength={500} />
              <FieldError errors={fe?.address} />
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="f-note">Catatan (opsional)</Label>
              <textarea id="f-note" name="note" defaultValue={initial.note} className={textareaClass} maxLength={500} />
            </div>
          </CardContent>
          {canEdit && (
            <CardFooter className="mt-6 justify-end gap-2">
              {!initial.id && <Button type="button" variant="outline" asChild><Link href="/customers">Batal</Link></Button>}
              <SubmitButton>{initial.id ? "Simpan perubahan" : "Simpan pelanggan"}</SubmitButton>
            </CardFooter>
          )}
        </fieldset>
      </form>
    </Card>
  );
}
