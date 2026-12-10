"use client";
import { startTransition, useActionState, useEffect, useState } from "react";
import { Loader2Icon, PackageOpenIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmptyState } from "@/components/shared/empty-state";
import { FieldError, selectClass, textareaClass } from "@/components/shared/form-fields";
import { useActionToast } from "@/components/shared/action-toast";
import type { ActionState } from "@/lib/action";
import { VariantPicker, type VariantOption } from "./variant-picker";
import { qty } from "./format";

type Line = { variant: VariantOption; quantity: string; unitCost: string };
type Props = {
  mode: "in" | "out";
  options: VariantOption[];
  canViewCost: boolean;
  reasons?: Record<string, string>;
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
};

export function StockMoveForm({ mode, options, canViewCost, reasons, action }: Props) {
  const [state, dispatch, pending] = useActionState(action, null);
  useActionToast(state);
  const [lines, setLines] = useState<Line[]>([]);
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const fe = state?.fieldErrors;

  // Clear the form after a successful save (the stock numbers on screen refresh from the server).
  useEffect(() => {
    if (state?.ok) startTransition(() => { setLines([]); setNote(""); setReason(""); });
  }, [state]);

  const showCost = mode === "in" && canViewCost;
  const update = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData();
    fd.set("note", note);
    if (mode === "out") fd.set("reason", reason);
    fd.set("lines", JSON.stringify(lines.map((l) => ({ variantId: l.variant.id, quantity: l.quantity, ...(showCost ? { unitCost: l.unitCost } : {}) }))));
    startTransition(() => dispatch(fd));
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-6 lg:grid-cols-[1fr_300px]">
      <Card>
        <CardHeader>
          <CardTitle>{mode === "in" ? "Produk yang masuk" : "Produk yang keluar"}</CardTitle>
          <CardDescription>
            {mode === "in"
              ? "Untuk barang datang dari pemasok, hasil produksi, atau stok awal."
              : "Untuk barang rusak, kedaluwarsa, hilang, atau dipakai sendiri. Penjualan tercatat otomatis dari kasir."}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <VariantPicker options={options} exclude={new Set(lines.map((l) => l.variant.id))} onPick={(v) => setLines((ls) => [...ls, { variant: v, quantity: "1", unitCost: canViewCost && Number(v.costPrice) > 0 ? v.costPrice.replace(/\.00$/, "") : "" }])} />
          {lines.length === 0 ? (
            <EmptyState icon={PackageOpenIcon} title="Belum ada produk" description="Cari atau scan produk di atas untuk menambahkannya." />
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">Produk</th>
                    <th className="px-2 py-2 text-right font-medium">Stok sekarang</th>
                    <th className="px-2 py-2 font-medium">Jumlah</th>
                    {showCost && <th className="px-2 py-2 font-medium">Harga beli / unit</th>}
                    <th className="px-2 py-2 font-medium"><span className="sr-only">Hapus</span></th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l, i) => (
                    <tr key={l.variant.id} className="border-t">
                      <td className="px-3 py-1.5">
                        <div className="font-medium">{l.variant.label}</div>
                        <div className="text-xs text-muted-foreground">{l.variant.sku}</div>
                      </td>
                      <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{qty(l.variant.quantity)} {l.variant.unit}</td>
                      <td className="px-2 py-1.5">
                        <Input aria-label={`Jumlah ${l.variant.label}`} inputMode="decimal" className="h-8 w-24" value={l.quantity} onChange={(e) => update(i, { quantity: e.target.value })} />
                      </td>
                      {showCost && (
                        <td className="px-2 py-1.5">
                          <Input aria-label={`Harga beli ${l.variant.label}`} inputMode="numeric" placeholder="Opsional" className="h-8 w-32" value={l.unitCost} onChange={(e) => update(i, { unitCost: e.target.value })} />
                        </td>
                      )}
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
          {showCost && <p className="text-xs text-muted-foreground">Harga beli dipakai untuk menghitung modal rata-rata (HPP). Kosongkan bila tidak berubah.</p>}
        </CardContent>
      </Card>
      <div className="grid content-start gap-4">
        <Card>
          <CardContent className="grid gap-4">
            {mode === "out" && reasons && (
              <div className="grid gap-1.5">
                <Label htmlFor="f-reason">Alasan</Label>
                <select id="f-reason" value={reason} onChange={(e) => setReason(e.target.value)} className={selectClass}>
                  <option value="">Pilih alasan</option>
                  {Object.entries(reasons).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                <FieldError errors={fe?.reason} />
              </div>
            )}
            <div className="grid gap-1.5">
              <Label htmlFor="f-note">Keterangan {mode === "out" ? "" : "(opsional)"}</Label>
              <textarea id="f-note" value={note} onChange={(e) => setNote(e.target.value)} className={textareaClass} placeholder={mode === "in" ? "Contoh: Kiriman dari CV Sumber Rejeki" : "Contoh: Kemasan sobek"} />
              <FieldError errors={fe?.note} />
            </div>
          </CardContent>
        </Card>
        <Button type="submit" disabled={pending || lines.length === 0}>
          {pending && <Loader2Icon className="animate-spin" />}
          {pending ? "Menyimpan..." : mode === "in" ? "Simpan stok masuk" : "Simpan stok keluar"}
        </Button>
      </div>
    </form>
  );
}
