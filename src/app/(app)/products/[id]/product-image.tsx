"use client";
import { useActionState, useRef } from "react";
import Image from "next/image";
import { toast } from "sonner";
import { ImageIcon, Loader2Icon, Trash2Icon, UploadIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useActionToast } from "@/components/shared/action-toast";
import { removeProductImageAction, uploadProductImageAction } from "@/modules/catalog/actions";

export function ProductImage({ productId, imageUrl, enabled }: { productId: string; imageUrl: string | null; enabled: boolean }) {
  const [up, upload, uploading] = useActionState(uploadProductImageAction, null);
  const [rm, remove, removing] = useActionState(removeProductImageAction, null);
  useActionToast(up);
  useActionToast(rm);
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Gambar produk</CardTitle>
        <CardDescription>JPG, PNG, atau WebP, maksimal 2 MB. Tampil di layar kasir.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-4">
        <div className="relative flex size-28 items-center justify-center overflow-hidden rounded-lg border bg-muted">
          {imageUrl ? <Image src={imageUrl} alt="Gambar produk" fill sizes="112px" className="object-cover" /> : <ImageIcon className="size-8 text-muted-foreground" />}
        </div>
        {enabled ? (
          <div className="flex flex-wrap gap-2">
            <form ref={formRef} action={upload}>
              <input type="hidden" name="productId" value={productId} />
              <input id="product-image" name="image" type="file" accept="image/jpeg,image/png,image/webp" className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f && f.size > 2 * 1024 * 1024) { e.target.value = ""; toast.error("Ukuran gambar maksimal 2 MB"); return; }
                  if (f) formRef.current?.requestSubmit();
                }} />
              <Button type="button" variant="outline" size="sm" disabled={uploading} onClick={() => document.getElementById("product-image")?.click()}>
                {uploading ? <Loader2Icon className="animate-spin" /> : <UploadIcon />} {imageUrl ? "Ganti gambar" : "Unggah gambar"}
              </Button>
            </form>
            {imageUrl && (
              <form action={remove}>
                <input type="hidden" name="productId" value={productId} />
                <Button type="submit" variant="ghost" size="sm" disabled={removing}><Trash2Icon /> Hapus</Button>
              </form>
            )}
          </div>
        ) : (
          <p className="max-w-sm text-sm text-muted-foreground">Unggah gambar belum aktif. Pemilik perlu menghubungkan penyimpanan Vercel Blob ke proyek ini.</p>
        )}
      </CardContent>
    </Card>
  );
}

