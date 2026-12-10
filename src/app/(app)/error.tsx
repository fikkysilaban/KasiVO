"use client";
import { AlertTriangleIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border bg-background px-6 py-16 text-center">
      <AlertTriangleIcon className="size-8 text-destructive" />
      <h2 className="text-lg font-semibold">Terjadi kesalahan</h2>
      <p className="max-w-md text-sm text-muted-foreground">
        Halaman ini gagal dimuat. Coba lagi, dan hubungi admin jika masalah berlanjut.
        {error.digest && <span className="mt-1 block text-xs">Kode: {error.digest}</span>}
      </p>
      <Button onClick={reset}>Coba lagi</Button>
    </div>
  );
}
