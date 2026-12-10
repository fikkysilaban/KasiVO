"use client";
import { useState, useTransition } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { CameraIcon, Loader2Icon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { FieldError, selectClass } from "@/components/shared/form-fields";
import { PAYMENT_METHODS } from "@/modules/sales/schemas";
import { deleteExpenseAction, saveExpenseAction } from "@/modules/expenses/actions";

export type ExpenseValue = { id?: string; businessDate: string; categoryId: string; amount: string; method: string; description: string; photoUrl: string | null };

/** Phone photos are often 3–8 MB: shrink to ≤1600 px JPEG before upload. */
async function shrink(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("toBlob"))), "image/jpeg", 0.8));
  } catch {
    return file;
  }
}

export function ExpenseSheet({ categories, initial, photosEnabled, trigger }: {
  categories: { id: string; name: string }[]; initial: ExpenseValue; photosEnabled: boolean; trigger: "new" | "edit";
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(initial.photoUrl);
  const [removePhoto, setRemovePhoto] = useState(false);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    fd.delete("photoFile");
    if (photo) fd.set("photo", photo, "nota.jpg");
    if (removePhoto) fd.set("removePhoto", "true");
    start(async () => {
      try {
        const r = await saveExpenseAction(null, fd);
        setErrors(r?.fieldErrors ?? {});
        if (!r?.ok) { toast.error(r?.message ?? "Terjadi kesalahan"); return; }
        toast.success(r.message);
        setOpen(false); setPhoto(null); setRemovePhoto(false);
        router.refresh();
      } catch {
        toast.error("Gagal menyimpan. Periksa koneksi lalu coba lagi.");
      }
    });
  }

  function remove() {
    if (!initial.id || !window.confirm("Hapus catatan biaya ini?")) return;
    const fd = new FormData();
    fd.set("id", initial.id);
    start(async () => {
      const r = await deleteExpenseAction(null, fd);
      if (!r?.ok) { toast.error(r?.message ?? "Terjadi kesalahan"); return; }
      toast.success(r.message);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <>
      {trigger === "new"
        ? <Button onClick={() => setOpen(true)}><PlusIcon /> Catat biaya</Button>
        : <Button variant="ghost" size="icon" aria-label={`Ubah ${initial.description}`} onClick={() => setOpen(true)}><PencilIcon /></Button>}
      <Sheet open={open} onOpenChange={(o) => !pending && setOpen(o)}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>{initial.id ? "Ubah biaya" : "Catat biaya operasional"}</SheetTitle>
            <SheetDescription>Pengeluaran usaha di luar pembelian stok, misalnya sewa, listrik, atau gaji.</SheetDescription>
          </SheetHeader>
          <form onSubmit={submit} className="grid gap-4 px-4 pb-6" noValidate>
            {initial.id && <input type="hidden" name="id" value={initial.id} />}
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="e-date">Tanggal</Label>
                <Input id="e-date" name="businessDate" type="date" defaultValue={initial.businessDate} />
                <FieldError errors={errors.businessDate} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="e-amount">Nominal (Rp)</Label>
                <Input id="e-amount" name="amount" inputMode="numeric" defaultValue={initial.amount} placeholder="0" />
                <FieldError errors={errors.amount} />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="e-category">Kategori</Label>
              <select id="e-category" name="categoryId" defaultValue={initial.categoryId} className={selectClass}>
                <option value="">Pilih kategori</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <FieldError errors={errors.categoryId} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="e-method">Dibayar dengan</Label>
              <select id="e-method" name="method" defaultValue={initial.method} className={selectClass}>
                {Object.entries(PAYMENT_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="e-desc">Keterangan</Label>
              <Input id="e-desc" name="description" defaultValue={initial.description} maxLength={300} placeholder="Contoh: Token listrik Desember" />
              <FieldError errors={errors.description} />
            </div>
            {photosEnabled ? (
              <div className="grid gap-2">
                <Label htmlFor="e-photo">Foto nota (opsional)</Label>
                {preview && !removePhoto && (
                  <div className="relative h-40 overflow-hidden rounded-md border bg-muted">
                    <Image src={preview} alt="Foto nota" fill sizes="400px" className="object-contain" unoptimized={preview.startsWith("blob:")} />
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <input id="e-photo" name="photoFile" type="file" accept="image/*" capture="environment" className="sr-only"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const small = await shrink(f);
                      if (small.size > 2 * 1024 * 1024) { toast.error("Foto terlalu besar, maksimal 2 MB"); return; }
                      setPhoto(small); setRemovePhoto(false); setPreview(URL.createObjectURL(small));
                    }} />
                  <Button type="button" variant="outline" size="sm" onClick={() => document.getElementById("e-photo")?.click()}><CameraIcon /> {preview && !removePhoto ? "Ganti foto" : "Ambil / pilih foto"}</Button>
                  {preview && !removePhoto && (
                    <Button type="button" variant="ghost" size="sm" onClick={() => { setPhoto(null); setRemovePhoto(Boolean(initial.photoUrl)); setPreview(null); }}><Trash2Icon /> Hapus foto</Button>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Unggah foto nota belum aktif. Hubungkan penyimpanan Vercel Blob untuk mengaktifkannya.</p>
            )}
            <Button type="submit" disabled={pending}>{pending && <Loader2Icon className="animate-spin" />} {initial.id ? "Simpan perubahan" : "Simpan biaya"}</Button>
            {initial.id && <Button type="button" variant="ghost" className="text-destructive" disabled={pending} onClick={remove}><Trash2Icon /> Hapus biaya ini</Button>}
          </form>
        </SheetContent>
      </Sheet>
    </>
  );
}
