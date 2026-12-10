"use client";
import { useActionState } from "react";
import { AlertCircleIcon } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { SubmitButton, TextField } from "@/components/shared/form-fields";
import { registerBusinessAction } from "@/modules/tenancy/actions";

export function RegisterForm() {
  const [state, action] = useActionState(registerBusinessAction, null);
  const fe = state?.fieldErrors;
  return (
    <form action={action} className="grid gap-4" noValidate>
      {state && !state.ok && (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      )}
      <TextField label="Nama usaha" name="businessName" placeholder="Toko Sumber Rejeki" errors={fe?.businessName} required />
      <TextField label="Nama outlet pertama" name="outletName" placeholder="Cabang Utama" defaultValue="Outlet Utama" errors={fe?.outletName} required />
      <TextField label="Nama Anda" name="ownerName" autoComplete="name" errors={fe?.ownerName} required />
      <TextField label="Email" name="email" type="email" autoComplete="email" errors={fe?.email} required />
      <TextField label="Kata sandi" name="password" type="password" autoComplete="new-password" hint="Minimal 8 karakter" errors={fe?.password} required />
      <SubmitButton className="w-full" pendingText="Mendaftarkan...">Daftar dan mulai</SubmitButton>
    </form>
  );
}
