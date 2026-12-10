"use client";
import { startTransition, useActionState, useMemo, useState } from "react";
import Link from "next/link";
import { Loader2Icon, SearchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldError, textareaClass } from "@/components/shared/form-fields";
import { useActionToast } from "@/components/shared/action-toast";
import { stockOpnameAction } from "@/modules/inventory/actions";
import type { VariantOption } from "../../_components/variant-picker";
import { qty, signedQty } from "../../_components/format";

export function OpnameForm({ options }: { options: VariantOption[] }) {
  const [state, dispatch, pending] = useActionState(stockOpnameAction, null);
  useActionToast(state);
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [q, setQ] = useState("");
  const [note, setNote] = useState("");
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? options.filter((o) => o.label.toLowerCase().includes(s) || o.sku.toLowerCase().includes(s) || o.barcode === q.trim()) : options;
  }, [q, options]);
  const filled = Object.entries(counts).filter(([, v]) => v.trim() !== "");
  const diffCount = filled.filter(([id, v]) => Number(v.replace(",", ".")) !== Number(options.find((o) => o.id === id)?.quantity)).length;

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!window.confirm(`Posting stok opname untuk ${filled.length} produk? Stok akan disesuaikan dan tidak bisa dibatalkan.`)) return;
    const fd = new FormData();
    fd.set("note", note);
    fd.set("lines", JSON.stringify(filled.map(([variantId, countedQuantity]) => ({ variantId, countedQuantity }))));
    startTransition(() => dispatch(fd));
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-6 lg:grid-cols-[1fr_300px]">
      <Card className="py-0">
        <CardContent className="grid gap-0 px-0">
          <div className="relative border-b p-3">
            <SearchIcon className="pointer-events-none absolute left-6 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Saring nama, SKU, atau barcode" className="pl-9" aria-label="Saring produk" />
          </div>
          <div className="max-h-[60vh] overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-muted text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 font-medium">Produk</th>
                  <th className="px-2 py-2 text-right font-medium">Stok sistem</th>
                  <th className="px-2 py-2 font-medium">Hasil hitung</th>
                  <th className="px-4 py-2 text-right font-medium">Selisih</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((o) => {
                  const v = counts[o.id] ?? "";
                  const n = Number(v.replace(",", "."));
                  const diff = v.trim() !== "" && Number.isFinite(n) ? String(Math.round((n - Number(o.quantity)) * 1000) / 1000) : null;
                  return (
                    <tr key={o.id} className="border-t">
                      <td className="px-4 py-1.5"><div className="font-medium">{o.label}</div><div className="text-xs text-muted-foreground">{o.sku}</div></td>
                      <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{qty(o.quantity)} {o.unit}</td>
                      <td className="px-2 py-1.5">
                        <Input aria-label={`Hasil hitung ${o.label}`} inputMode="decimal" className="h-8 w-24" value={v} onChange={(e) => setCounts((c) => ({ ...c, [o.id]: e.target.value }))} />
                      </td>
                      <td className={`px-4 py-1.5 text-right tabular-nums ${diff && Number(diff) < 0 ? "text-destructive" : diff && Number(diff) > 0 ? "text-success" : "text-muted-foreground"}`}>
                        {diff == null ? "" : Number(diff) === 0 ? "Sesuai" : signedQty(diff)}
                      </td>
                    </tr>
                  );
                })}
                {shown.length === 0 && <tr><td colSpan={4} className="p-6 text-center text-muted-foreground">Tidak ada produk yang cocok.</td></tr>}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
      <div className="grid content-start gap-4">
        <Card>
          <CardContent className="grid gap-3 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Produk dihitung</span><span className="font-medium">{filled.length}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Ada selisih</span><span className="font-medium">{diffCount}</span></div>
            <div className="grid gap-1.5">
              <Label htmlFor="f-note">Catatan (opsional)</Label>
              <textarea id="f-note" value={note} onChange={(e) => setNote(e.target.value)} className={textareaClass} placeholder="Contoh: Opname akhir bulan Desember" />
            </div>
            <FieldError errors={state?.fieldErrors?.lines} />
            <p className="text-xs text-muted-foreground">Stok sistem dibaca ulang saat posting, jadi penjualan selama penghitungan tetap terhitung.</p>
          </CardContent>
        </Card>
        <Button type="submit" disabled={pending || filled.length === 0}>
          {pending && <Loader2Icon className="animate-spin" />}
          {pending ? "Memposting..." : "Posting stok opname"}
        </Button>
        <Button variant="outline" asChild><Link href="/inventory/opname">Batal</Link></Button>
      </div>
    </form>
  );
}
