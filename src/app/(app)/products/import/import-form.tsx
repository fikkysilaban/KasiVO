"use client";
import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { UploadIcon } from "lucide-react";
import { toast } from "sonner";
import { importProductsAction, type ImportActionState } from "@/modules/catalog/actions";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ImportForm() {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ImportActionState | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <form
      ref={formRef}
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const file = fd.get("file");
        if (file instanceof File && file.size > 2 * 1024 * 1024) {
          toast.error("Ukuran file maksimal 2 MB");
          return;
        }
        start(async () => {
          try {
            const r = await importProductsAction(fd);
            setResult(r);
            if (r.ok) {
              toast.success(r.message ?? "Impor selesai");
              formRef.current?.reset();
            } else toast.error(r.message ?? "Impor gagal");
          } catch {
            toast.error("Gagal mengunggah. Periksa koneksi lalu coba lagi.");
          }
        });
      }}
    >
      <div className="grid gap-2">
        <Label htmlFor="import-file">File produk</Label>
        <Input id="import-file" name="file" type="file" required accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" />
      </div>
      <div>
        <Button type="submit" disabled={pending}>
          <UploadIcon /> {pending ? "Mengimpor..." : "Impor produk"}
        </Button>
      </div>
      {result?.ok && (
        <Alert role="status">
          <AlertTitle>{result.message}</AlertTitle>
          <AlertDescription>
            <Link href="/products" className="underline">Lihat daftar produk</Link>
          </AlertDescription>
        </Alert>
      )}
      {result && !result.ok && (
        <Alert variant="destructive" role="alert">
          <AlertTitle>{result.message}</AlertTitle>
          {result.errors && result.errors.length > 0 && (
            <AlertDescription>
              <ul className="mt-1 grid gap-1">
                {result.errors.map((e) => (
                  <li key={e.row}>Baris {e.row}: {e.message}</li>
                ))}
              </ul>
            </AlertDescription>
          )}
        </Alert>
      )}
    </form>
  );
}
