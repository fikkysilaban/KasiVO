"use client";
import { useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircleIcon, Loader2Icon } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/shared/form-fields";
import { authClient } from "@/lib/auth-client";

function safeNext(next: string | null) {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
}

export function VerifyForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [backup, setBackup] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const code = String(form.get("code") ?? "").replace(/\s/g, "");
    const trustDevice = form.get("trust") === "on";
    if (!code) { setError("Masukkan kodenya"); return; }
    setError(null);
    start(async () => {
      const { error } = backup
        ? await authClient.twoFactor.verifyBackupCode({ code, trustDevice })
        : await authClient.twoFactor.verifyTotp({ code, trustDevice });
      if (error) {
        setError(error.status === 429 ? "Terlalu banyak percobaan. Coba lagi sebentar lagi."
          : error.status === 401 && /expired|invalid two factor cookie/i.test(error.message ?? "") ? "Sesi verifikasi habis. Masuk ulang dari awal."
          : "Kode salah atau sudah kedaluwarsa");
        return;
      }
      router.replace(safeNext(params.get("next")));
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate>
      {error && (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <TextField key={backup ? "b" : "t"} label={backup ? "Kode cadangan" : "Kode 6 digit"} name="code" autoComplete="one-time-code"
        inputMode={backup ? "text" : "numeric"} maxLength={backup ? 20 : 6} autoFocus required />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="trust" className="size-4 accent-primary" /> Percayai perangkat ini selama 30 hari
      </label>
      <Button type="submit" disabled={pending} className="w-full">
        {pending && <Loader2Icon className="animate-spin" />} Verifikasi
      </Button>
      <button type="button" className="text-sm text-primary hover:underline" onClick={() => { setBackup(!backup); setError(null); }}>
        {backup ? "Pakai kode dari aplikasi autentikator" : "HP hilang? Pakai kode cadangan"}
      </button>
    </form>
  );
}
