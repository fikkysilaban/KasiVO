"use client";
import { useActionState, useState } from "react";
import { CheckIcon, PencilIcon, TagsIcon, Trash2Icon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/shared/empty-state";
import { FieldError, SubmitButton } from "@/components/shared/form-fields";
import { useActionToast } from "@/components/shared/action-toast";
import { deleteCategoryAction, saveCategoryAction } from "@/modules/catalog/actions";

type Category = { id: string; name: string; productCount: number };

function CategoryRow({ c }: { c: Category }) {
  const [editing, setEditing] = useState(false);
  const [saveState, save, saving] = useActionState(async (prev: Parameters<typeof saveCategoryAction>[0], fd: FormData) => {
    const r = await saveCategoryAction(prev, fd);
    if (r?.ok) setEditing(false);
    return r;
  }, null);
  const [delState, del, deleting] = useActionState(deleteCategoryAction, null);
  useActionToast(saveState);
  useActionToast(delState);

  if (editing)
    return (
      <li className="py-2">
        <form action={save} className="flex items-center gap-2">
          <input type="hidden" name="id" value={c.id} />
          <Input name="name" defaultValue={c.name} aria-label="Nama kategori" autoFocus className="h-8" />
          <Button type="submit" size="icon" variant="ghost" disabled={saving} aria-label="Simpan"><CheckIcon /></Button>
          <Button type="button" size="icon" variant="ghost" onClick={() => setEditing(false)} aria-label="Batal"><XIcon /></Button>
        </form>
        <FieldError errors={saveState?.fieldErrors?.name} />
      </li>
    );
  return (
    <li className="flex items-center gap-2 py-2">
      <div className="flex-1">
        <div className="text-sm font-medium">{c.name}</div>
        <div className="text-xs text-muted-foreground">{c.productCount} produk</div>
      </div>
      <Button size="icon" variant="ghost" onClick={() => setEditing(true)} aria-label={`Ubah ${c.name}`}><PencilIcon /></Button>
      <form
        action={del}
        onSubmit={(e) => {
          if (!window.confirm(`Hapus kategori "${c.name}"? ${c.productCount} produk akan menjadi tanpa kategori.`)) e.preventDefault();
        }}
      >
        <input type="hidden" name="id" value={c.id} />
        <Button size="icon" variant="ghost" type="submit" disabled={deleting} aria-label={`Hapus ${c.name}`}><Trash2Icon /></Button>
      </form>
    </li>
  );
}

export function CategoriesManager({ categories }: { categories: Category[] }) {
  const [state, action] = useActionState(saveCategoryAction, null);
  useActionToast(state);
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <Card>
        <CardHeader><CardTitle>Daftar kategori</CardTitle></CardHeader>
        <CardContent>
          {categories.length === 0 ? (
            <EmptyState icon={TagsIcon} title="Belum ada kategori" description="Contoh: Minuman, Makanan, Sembako." />
          ) : (
            <ul className="divide-y">{categories.map((c) => <CategoryRow key={c.id + c.name} c={c} />)}</ul>
          )}
        </CardContent>
      </Card>
      <Card className="h-fit">
        <CardHeader><CardTitle>Tambah kategori</CardTitle></CardHeader>
        <CardContent>
          <form action={action} className="grid gap-3" noValidate>
            <Input name="name" placeholder="Nama kategori" aria-label="Nama kategori baru" />
            <FieldError errors={state?.fieldErrors?.name} />
            <SubmitButton>Tambah</SubmitButton>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
