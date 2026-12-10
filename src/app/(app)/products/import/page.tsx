import type { Metadata } from "next";
import Link from "next/link";
import { DownloadIcon } from "lucide-react";
import { requireContext, can } from "@/lib/session";
import { IMPORT_COLUMNS, MAX_IMPORT_ROWS } from "@/modules/catalog/transfer";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ImportForm } from "./import-form";

export const metadata: Metadata = { title: "Impor Produk" };

export default async function ImportProductsPage() {
  const ctx = await requireContext();
  if (!can(ctx, "product.manage")) return <Forbidden />;
  const outletName = ctx.outlets.find((o) => o.id === ctx.activeOutletId)?.name ?? "aktif";
  return (
    <div className="grid gap-6">
      <PageHeader
        title="Impor Produk"
        description={`Tambah atau perbarui banyak produk sekaligus dari Excel atau CSV. Stok awal masuk ke outlet ${outletName}.`}
        actions={
          <Button variant="outline" asChild>
            <Link href="/products">Kembali ke produk</Link>
          </Button>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <CardHeader>
            <CardTitle>Unggah file</CardTitle>
            <CardDescription>
              Format .xlsx atau .csv, maksimal 2 MB dan {MAX_IMPORT_ROWS} baris. Semua baris diperiksa dulu: jika ada satu baris yang salah, tidak ada yang diimpor.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ImportForm />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Templat</CardTitle>
            <CardDescription>Unduh templat, isi produk Anda, lalu unggah kembali.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <Button variant="outline" asChild>
              <a href="/products/import/template" download>
                <DownloadIcon /> Unduh templat Excel
              </a>
            </Button>
            <ul className="grid gap-2 text-sm">
              {IMPORT_COLUMNS.map((c) => (
                <li key={c.key}>
                  <span className="font-medium">{c.label}</span>
                  <span className="text-muted-foreground">: {c.hint}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
