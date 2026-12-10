"use client";
import { startTransition, useActionState, useMemo, useState } from "react";
import Link from "next/link";
import { Loader2Icon, PackageOpenIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmptyState } from "@/components/shared/empty-state";
import { FieldError, selectClass, textareaClass } from "@/components/shared/form-fields";
import { useActionToast } from "@/components/shared/action-toast";
import { formatRupiah } from "@/lib/money";
import { savePurchaseOrderAction } from "@/modules/purchasing/actions";
import { VariantPicker, type VariantOption } from "../inventory/_components/variant-picker";
import { qty } from "../inventory/_components/format";

type Line = { variant: VariantOption; quantity: string; unitCost: string };
type Initial = { id?: string; supplierId: string; expectedAt: string; note: string; lines: Line[] };

const num = (v: string) => {
  const s = v.replace(/rp/gi, "").replace(/\s/g, "");
  const n = /^\d+(\.\d{3})+(,\d{1,2})?$/.test(s) || s.includes(",") ? Number(s.replace(/\./g, "").replace(",", ".")) : Number(s);
  return Number.isFinite(n) ? n : 0;
};

export function PurchaseOrderForm({ suppliers, options, initial }: { suppliers: { id: string; name: string }[]; options: VariantOption[]; initial: Initial }) {
  const [state, dispatch, pending] = useActionState(savePurchaseOrderAction, null);
  useActionToast(state);
  const [supplierId, setSupplierId] = useState(initial.supplierId);
  const [expectedAt, setExpectedAt] = useState(initial.expectedAt);
  const [note, setNote] = useState(initial.note);
  const [lines, setLines] = useState<Line[]>(initial.lines);
  const fe = state?.fieldErrors;
  const update = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const total = useMemo(() => lines.reduce((a, l) => a + Math.round(num(l.quantity.replace(",", ".")) * num(l.unitCost) * 100) / 100, 0), [lines]);

  function submit(kind: "draft" | "order") {
    const fd = new FormData();
    if (initial.id) fd.set("id", initial.id);
    fd.set("supplierId", supplierId);
    fd.set("expectedAt", expectedAt);
    fd.set("note", note);
    fd.set("submit", kind);
    fd.set("lines", JSON.stringify(lines.map((l) => ({ variantId: l.variant.id, quantity: l.quantity, unitCost: l.unitCost }))));
    startTransition(() => dispatch(fd));
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); submit("order"); }} noValidate className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <Card>
        <CardHeader>
          <CardTitle>Barang yang dipesan</CardTitle>
          <CardDescription>Hanya produk yang stoknya dilacak. Harga beli bisa disesuaikan lagi saat barang diterima.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <VariantPicker options={options} exclude={new Set(lines.map((l) => l.variant.id))}
            onPick={(v) => setLines((ls) => [...ls, { variant: v, quantity: "1", unitCost: Number(v.costPrice) > 0 ? v.costPrice.replace(/\.00$/, "") : "" }])} />
          {lines.length === 0 ? (
            <EmptyState icon={PackageOpenIcon} title="Belum ada produk" description="Cari atau scan produk di atas untuk menambahkannya." />
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">Produk</th>
                    <th className="px-2 py-2 text-right font-medium">Stok</th>
                    <th className="px-2 py-2 font-medium">Jumlah</th>
                    <th className="px-2 py-2 font-medium">Harga beli / unit</th>
                    <th className="px-2 py-2 text-right font-medium">Subtotal</th>
                    <th className="px-2 py-2"><span className="sr-only">Hapus</span></th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l, i) => (
                    <tr key={l.variant.id} className="border-t">
                      <td className="px-3 py-1.5"><div className="font-medium">{l.variant.label}</div><div className="text-xs text-muted-foreground">{l.variant.sku}</div></td>
                      <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums text-muted-foreground">{qty(l.variant.quantity)} {l.variant.unit}</td>
                      <td className="px-2 py-1.5"><Input aria-label={`Jumlah ${l.variant.label}`} inputMode="decimal" className="h-8 w-24" value={l.quantity} onChange={(e) => update(i, { quantity: e.target.value })} /></td>
                      <td className="px-2 py-1.5"><Input aria-label={`Harga beli ${l.variant.label}`} inputMode="numeric" className="h-8 w-32" value={l.unitCost} onChange={(e) => update(i, { unitCost: e.target.value })} /></td>
                      <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{formatRupiah(Math.round(num(l.quantity.replace(",", ".")) * num(l.unitCost) * 100) / 100)}</td>
                      <td className="px-2 py-1.5 text-right"><Button type="button" variant="ghost" size="icon" aria-label={`Hapus ${l.variant.label}`} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}><Trash2Icon /></Button></td>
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
              <Label htmlFor="f-supplier">Pemasok</Label>
              <select id="f-supplier" value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className={selectClass}>
                <option value="">Pilih pemasok</option>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <FieldError errors={fe?.supplierId} />
              {suppliers.length === 0 && <p className="text-xs text-muted-foreground">Belum ada pemasok. <Link href="/suppliers/new" className="underline">Tambah pemasok</Link> dulu.</p>}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="f-expected">Perkiraan tiba (opsional)</Label>
              <Input id="f-expected" type="date" value={expectedAt} onChange={(e) => setExpectedAt(e.target.value)} />
              <FieldError errors={fe?.expectedAt} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="f-note">Catatan (opsional)</Label>
              <textarea id="f-note" value={note} onChange={(e) => setNote(e.target.value)} className={textareaClass} maxLength={500} placeholder="Contoh: bayar tempo 14 hari" />
            </div>
            <div className="flex justify-between border-t pt-3 text-base font-semibold"><span>Total</span><span className="tabular-nums">{formatRupiah(total)}</span></div>
          </CardContent>
        </Card>
        <Button type="submit" disabled={pending || lines.length === 0}>{pending && <Loader2Icon className="animate-spin" />} Simpan dan tandai dipesan</Button>
        <Button type="button" variant="outline" disabled={pending || lines.length === 0} onClick={() => submit("draft")}>Simpan sebagai draf</Button>
      </div>
    </form>
  );
}
