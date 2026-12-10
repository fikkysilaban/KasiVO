"use client";
import { useState, useTransition } from "react";
import { Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FieldError, TextField } from "@/components/shared/form-fields";
import { closeShiftAction } from "@/modules/shifts/actions";

export function CloseShiftForm({ shiftId, compact }: { shiftId: string; compact?: boolean }) {
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [pending, start] = useTransition();

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!window.confirm("Tutup shift? Setelah ditutup, shift tidak bisa dibuka lagi.")) return;
    const fd = new FormData(e.currentTarget);
    // Called directly so the toast still shows after the open-shift card disappears.
    start(async () => {
      const r = await closeShiftAction(null, fd);
      setErrors(r?.fieldErrors ?? {});
      if (r?.ok) toast.success(r.message); else if (r?.message) toast.error(r.message);
    });
  }

  if (compact)
    return (
      <form onSubmit={submit} className="flex items-center justify-end gap-1" noValidate>
        <input type="hidden" name="shiftId" value={shiftId} />
        <Input name="countedCash" aria-label="Uang di laci" placeholder="Uang di laci" className="h-8 w-28" inputMode="numeric" />
        <Button size="sm" variant="outline" disabled={pending}>Tutup</Button>
        <FieldError errors={errors.countedCash} />
      </form>
    );
  return (
    <form onSubmit={submit} className="grid gap-3" noValidate>
      <input type="hidden" name="shiftId" value={shiftId} />
      <TextField label="Uang tunai di laci (Rp)" name="countedCash" inputMode="numeric" errors={errors.countedCash} hint="Hitung semua uang tunai di laci, termasuk modal awal" />
      <TextField label="Catatan (opsional)" name="note" errors={errors.note} />
      <Button type="submit" disabled={pending}>{pending && <Loader2Icon className="animate-spin" />}{pending ? "Menutup..." : "Tutup shift"}</Button>
    </form>
  );
}
