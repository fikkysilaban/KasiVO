"use client";
import { useState, useTransition } from "react";
import { Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { TextField } from "@/components/shared/form-fields";
import { authClient } from "@/lib/auth-client";

export function ChangePasswordForm() {
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [pending, start] = useTransition();

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const f = new FormData(formEl);
    const currentPassword = String(f.get("currentPassword") ?? "");
    const newPassword = String(f.get("newPassword") ?? "");
    const confirm = String(f.get("confirm") ?? "");
    const errs: Record<string, string[]> = {};
    if (!currentPassword) errs.currentPassword = ["Wajib diisi"];
    if (newPassword.length < 8) errs.newPassword = ["Kata sandi minimal 8 karakter"];
    if (newPassword !== confirm) errs.confirm = ["Konfirmasi tidak sama"];
    setErrors(errs);
    if (Object.keys(errs).length) return;

    start(async () => {
      const { error } = await authClient.changePassword({ currentPassword, newPassword, revokeOtherSessions: true });
      if (error) {
        toast.error(error.code === "INVALID_PASSWORD" ? "Kata sandi saat ini salah" : "Gagal mengubah kata sandi");
        return;
      }
      formEl.reset();
      toast.success("Kata sandi berhasil diubah");
    });
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <Card>
        <CardContent className="grid gap-4">
          <TextField label="Kata sandi saat ini" name="currentPassword" type="password" autoComplete="current-password" errors={errors.currentPassword} />
          <TextField label="Kata sandi baru" name="newPassword" type="password" autoComplete="new-password" hint="Minimal 8 karakter" errors={errors.newPassword} />
          <TextField label="Ulangi kata sandi baru" name="confirm" type="password" autoComplete="new-password" errors={errors.confirm} />
        </CardContent>
        <CardFooter className="justify-end border-t pt-4">
          <Button type="submit" disabled={pending}>
            {pending && <Loader2Icon className="animate-spin" />}
            Simpan kata sandi
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
}
