"use client";
import { startTransition, useActionState, useState } from "react";
import { Loader2Icon, PackageOpenIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmptyState } from "@/components/shared/empty-state";
import { FieldError, selectClass, textareaClass } from "@/components/shared/form-fields";
import { useActionToast } from "@/components/shared/action-toast";
import { createTransferAction } from "@/modules/transfers/actions";
import { VariantPicker, type VariantOption } from "../../inventory/_components/variant-picker";
import { qty } from "../../inventory/_components/format";

type Line = { variant: VariantOption; quantity: string };

export function TransferForm({ destinations, options }: { destinations: { id: string; name: string; code: string }[]; options: VariantOption[] }) {
  const [state, dispatch, pending] = useActionState(createTransferAction, null);
  useActionToast(state);
  const [key] = useState(() => crypto.randomUUID());
  const [to, setTo] = useState(destinations.length === 1 ? destinations[0].id : "");
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const fe = state?.fieldErrors;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const fd = new FormData();
    fd.set("key", key);
    fd.set("toOutletId", to);
    fd.set("note", note);
    fd.set("lines", JSON.stringify(lines.map((l) => ({ variantId: l.variant.id, quantity: l.quantity }))));
    startTransition(() => dispatch(fd));
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <Card>
        <CardHeader>
          <CardTitle>Barang yang dikirim</CardTitle>
          <CardDescription>Hanya produk yang punya stok di outlet ini.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <VariantPicker options={options} exclude={new Set(lines.map((l) => l.variant.id))} onPick={(v) => setLines((ls) => [...ls, { variant: v, quantity: "1" }])} />
          {lines.length === 0 ? (
            <EmptyState icon={PackageOpenIcon} title="Belum ada produk" description="Cari atau scan produk di atas untuk menambahkannya." />
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">Produk</th>
                    <th className="px-2 py-2 text-right font-medium">Stok di sini</th>
                    <th className="px-2 py-2 font-medium">Jumlah kirim</th>
                    <th className="px-2 py-2"><span className="sr-only">Hapus</span></th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l, i) => (
                    <tr key={l.variant.id} className="border-t">
                      <td className="px-3 py-1.5"><div className="font-medium">{l.variant.label}</div><div className="text-xs text-muted-foreground">{l.variant.sku}</div></td>
                      <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums text-muted-foreground">{qty(l.variant.quantity)} {l.variant.unit}</td>
                      <td className="px-2 py-1.5">
                        <Input aria-label={`Jumlah kirim ${l.variant.label}`} inputMode="decimal" className="h-8 w-24" value={l.quantity}
                          onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)))} />
                      </td>
                      <td className="px-2 py-1.5 text-right">
                        <Button type="button" variant="ghost" size="icon" aria-label={`Hapus ${l.variant.label}`} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}><Trash2Icon /></Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <FieldError errors={fe?.lines} />
        </CardContent>
      </Card>
      <div className="grid content-start gap-4">
        <Card>
          <CardContent className="grid gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor="f-to">Outlet tujuan</Label>
              <select id="f-to" value={to} onChange={(e) => setTo(e.target.value)} className={selectClass}>
                <option value="">Pilih outlet</option>
                {destinations.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.code})</option>)}
              </select>
              <FieldError errors={fe?.toOutletId} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="f-note">Catatan (opsional)</Label>
              <textarea id="f-note" value={note} onChange={(e) => setNote(e.target.value)} className={textareaClass} maxLength={500} placeholder="Contoh: dikirim lewat kurir toko" />
            </div>
          </CardContent>
        </Card>
        <Button type="submit" disabled={pending || lines.length === 0}>{pending && <Loader2Icon className="animate-spin" />} Kirim stok</Button>
      </div>
    </form>
  );
}
