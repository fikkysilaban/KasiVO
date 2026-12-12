"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { TextField } from "@/components/shared/form-fields";
import { adjustPointsAction } from "@/modules/loyalty/actions";

export function AdjustPoints({ customerId }: { customerId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>Sesuaikan poin</Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="w-full sm:max-w-sm">
          <SheetHeader>
            <SheetTitle>Sesuaikan poin</SheetTitle>
            <SheetDescription>Isi angka positif untuk menambah, negatif untuk mengurangi. Tercatat di log aktivitas.</SheetDescription>
          </SheetHeader>
          <form className="grid gap-4 px-4" onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            fd.set("customerId", customerId);
            start(async () => {
              const r = await adjustPointsAction(fd);
              setErrors(r?.fieldErrors ?? {});
              if (!r?.ok) { toast.error(r?.message ?? "Terjadi kesalahan"); return; }
              toast.success(r.message);
              setOpen(false);
              router.refresh();
            });
          }}>
            <TextField label="Jumlah poin" name="points" inputMode="numeric" placeholder="Contoh: 50 atau -20" errors={errors.points} required />
            <TextField label="Alasan" name="note" placeholder="Contoh: bonus ulang tahun" errors={errors.note} required />
            <Button type="submit" disabled={pending}>{pending ? "Menyimpan..." : "Simpan"}</Button>
          </form>
        </SheetContent>
      </Sheet>
    </>
  );
}
