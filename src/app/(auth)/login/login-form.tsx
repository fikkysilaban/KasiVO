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

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email") ?? "").trim().toLowerCase();
    const password = String(form.get("password") ?? "");
    if (!email || !password) {
      setError("Email dan kata sandi wajib diisi");
      return;
    }
    setError(null);
    start(async () => {
      // Goes through /api/auth so Better Auth's rate limit applies (5 attempts/minute).
      const { data, error } = await authClient.signIn.email({ email, password });
      if (error) {
        setError(error.status === 429 ? "Terlalu banyak percobaan. Coba lagi sebentar lagi." : "Email atau kata sandi salah");
        return;
      }
      // 2FA accounts: the client plugin moves to /login/verify.
      if (data && "twoFactorRedirect" in data && data.twoFactorRedirect) return;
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
      <TextField label="Email" name="email" type="email" autoComplete="email" placeholder="nama@usaha.com" required />
      <TextField label="Kata sandi" name="password" type="password" autoComplete="current-password" required />
      <Button type="submit" disabled={pending} className="w-full">
        {pending && <Loader2Icon className="animate-spin" />}
        {pending ? "Memproses..." : "Masuk"}
      </Button>
    </form>
  );
}
