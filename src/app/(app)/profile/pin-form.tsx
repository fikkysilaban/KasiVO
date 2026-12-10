"use client";
import { useActionState } from "react";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { SubmitButton, TextField } from "@/components/shared/form-fields";
import { useActionToast } from "@/components/shared/action-toast";
import { setOwnPinAction } from "@/modules/users/actions";

export function PinForm({ hasPin, canApprove }: { hasPin: boolean; canApprove: boolean }) {
  const [state, action] = useActionState(setOwnPinAction, null);
  useActionToast(state);
  const fe = state?.fieldErrors;
  return (
    <Card>
      <CardHeader>
        <CardTitle>PIN supervisor</CardTitle>
        <CardDescription>
          {canApprove
            ? `PIN 6 angka untuk menyetujui diskon di atas batas kasir. ${hasPin ? "PIN Anda sudah diatur; isi untuk menggantinya." : "Anda belum punya PIN."}`
            : "Peran Anda belum bisa menyetujui diskon di kasir, tetapi PIN tetap bisa disiapkan."}
        </CardDescription>
      </CardHeader>
      <form action={action} noValidate>
        <CardContent className="grid gap-4">
          <TextField label="Kata sandi akun" name="accountPassword" type="password" autoComplete="current-password" errors={fe?.accountPassword} />
          <TextField label="PIN baru (6 angka)" name="pin" type="password" inputMode="numeric" maxLength={6} autoComplete="off" errors={fe?.pin} />
          <TextField label="Ulangi PIN" name="confirmPin" type="password" inputMode="numeric" maxLength={6} autoComplete="off" errors={fe?.confirmPin} />
        </CardContent>
        <CardFooter className="mt-4 justify-end">
          <SubmitButton>Simpan PIN</SubmitButton>
        </CardFooter>
      </form>
    </Card>
  );
}
