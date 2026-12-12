import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { VerifyForm } from "./verify-form";

export const metadata: Metadata = { title: "Verifikasi 2 Langkah" };

export default function VerifyPage() {
  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-brand">Verifikasi 2 langkah</h1>
        <p className="mt-1 text-sm text-muted-foreground">Buka aplikasi autentikator di HP Anda (misalnya Google Authenticator) dan masukkan 6 digit kode untuk KasiVO.</p>
      </div>
      <Suspense>
        <VerifyForm />
      </Suspense>
      <p className="text-center text-sm text-muted-foreground">
        <Link href="/login" className="font-medium text-primary hover:underline">Kembali ke halaman masuk</Link>
      </p>
    </div>
  );
}
