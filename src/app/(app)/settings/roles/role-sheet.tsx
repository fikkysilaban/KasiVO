"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CopyIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { FieldError, TextField } from "@/components/shared/form-fields";
import { deleteRoleAction, saveRoleAction } from "@/modules/roles/actions";

type Group = { title: string; items: { key: string; label: string }[] };

export function RoleSheet({ mode, groups, held, initial }: {
  mode: "new" | "edit" | "copy"; groups: Group[]; held: string[]; initial?: { id?: string; name: string; permissions: string[] };
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [checked, setChecked] = useState<Set<string>>(() => new Set(initial?.permissions ?? []));
  const can = new Set(held);
  const toggle = (k: string, on: boolean) => setChecked((s) => { const n = new Set(s); if (on) n.add(k); else n.delete(k); return n; });

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    fd.delete("permissions");
    for (const k of checked) fd.append("permissions", k);
    start(async () => {
      try {
        const r = await saveRoleAction(fd);
        setErrors(r?.fieldErrors ?? {});
        if (!r?.ok) { toast.error(r?.message ?? "Terjadi kesalahan"); return; }
        toast.success(r.message);
        setOpen(false);
        router.refresh();
      } catch {
        toast.error("Gagal menyimpan. Periksa koneksi lalu coba lagi.");
      }
    });
  }

  const name = initial?.name ?? "";
  return (
    <>
      {mode === "new" && <Button onClick={() => setOpen(true)}><PlusIcon /> Buat peran</Button>}
      {mode === "edit" && <Button variant="outline" size="sm" onClick={() => setOpen(true)} aria-label={`Ubah peran ${name}`}><PencilIcon /> Ubah</Button>}
      {mode === "copy" && <Button variant="outline" size="sm" onClick={() => setOpen(true)} aria-label={`Salin peran ${name.replace(" (salinan)", "")}`}><CopyIcon /> Salin jadi peran baru</Button>}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>{mode === "edit" ? `Ubah peran ${name}` : "Peran baru"}</SheetTitle>
            <SheetDescription>Centang izin yang boleh dipakai peran ini. Izin yang tidak Anda miliki sendiri tidak bisa diberikan.</SheetDescription>
          </SheetHeader>
          <form onSubmit={submit} className="grid gap-5 px-4 pb-6">
            {initial?.id && mode === "edit" && <input type="hidden" name="id" value={initial.id} />}
            <TextField label="Nama peran" name="name" defaultValue={name} errors={errors.name} required placeholder="Contoh: Kasir Senior" />
            {groups.map((g) => (
              <fieldset key={g.title} className="grid gap-2">
                <legend className="mb-1 text-sm font-medium">{g.title}</legend>
                {g.items.map((i) => (
                  <label key={i.key} className="flex items-start gap-2 text-sm has-[:disabled]:opacity-50">
                    <input type="checkbox" className="mt-0.5 size-4 accent-primary" checked={checked.has(i.key)} disabled={!can.has(i.key)}
                      onChange={(e) => toggle(i.key, e.target.checked)} />
                    <span>{i.label}</span>
                  </label>
                ))}
              </fieldset>
            ))}
            <FieldError errors={errors.permissions} />
            <Button type="submit" disabled={pending}>{pending ? "Menyimpan..." : "Simpan peran"}</Button>
          </form>
        </SheetContent>
      </Sheet>
    </>
  );
}

export function DeleteRoleButton({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState(false);
  if (!confirm) return <Button variant="ghost" size="sm" onClick={() => setConfirm(true)} aria-label={`Hapus peran ${name}`}><Trash2Icon /> Hapus</Button>;
  return (
    <span className="flex items-center gap-2">
      <Button variant="destructive" size="sm" disabled={pending} onClick={() => {
        const fd = new FormData();
        fd.set("id", id);
        start(async () => {
          const r = await deleteRoleAction(fd);
          if (!r?.ok) { toast.error(r?.message ?? "Terjadi kesalahan"); setConfirm(false); return; }
          toast.success(r.message);
          router.refresh();
        });
      }}>Ya, hapus</Button>
      <Button variant="ghost" size="sm" onClick={() => setConfirm(false)}>Batal</Button>
    </span>
  );
}
