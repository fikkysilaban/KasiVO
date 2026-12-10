"use client";
import { useActionState, useState } from "react";
import { Settings2Icon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { SubmitButton, TextField } from "@/components/shared/form-fields";
import { useActionToast } from "@/components/shared/action-toast";
import { addExpenseCategoryAction, deleteExpenseCategoryAction } from "@/modules/expenses/actions";

function DeleteCategory({ id, name }: { id: string; name: string }) {
  const [state, action, pending] = useActionState(deleteExpenseCategoryAction, null);
  useActionToast(state);
  return (
    <form action={action} onSubmit={(e) => { if (!window.confirm(`Hapus kategori ${name}? Biaya lama tetap tersimpan.`)) e.preventDefault(); }}>
      <input type="hidden" name="id" value={id} />
      <Button variant="ghost" size="icon" disabled={pending} aria-label={`Hapus kategori ${name}`}><Trash2Icon /></Button>
    </form>
  );
}

export function CategoriesSheet({ categories }: { categories: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState(addExpenseCategoryAction, null);
  useActionToast(state);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}><Settings2Icon /> Kategori</Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-sm">
          <SheetHeader>
            <SheetTitle>Kategori biaya</SheetTitle>
            <SheetDescription>Kelompokkan pengeluaran agar laporan laba rugi mudah dibaca.</SheetDescription>
          </SheetHeader>
          <div className="grid gap-4 px-4 pb-6">
            <ul className="divide-y rounded-md border">
              {categories.map((c) => (
                <li key={c.id} className="flex items-center justify-between py-1 pl-3 pr-1 text-sm">{c.name}<DeleteCategory id={c.id} name={c.name} /></li>
              ))}
            </ul>
            <form action={action} className="grid gap-2" noValidate>
              <TextField label="Kategori baru" name="name" errors={state?.fieldErrors?.name} placeholder="Contoh: Internet" />
              <SubmitButton>Tambah kategori</SubmitButton>
            </form>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
