"use client";
import { useState } from "react";
import { PackageOpenIcon, PrinterIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmptyState } from "@/components/shared/empty-state";
import { selectClass } from "@/components/shared/form-classes";
import { formatRupiah } from "@/lib/money";
import { VariantPicker, type VariantOption } from "../../inventory/_components/variant-picker";

type Line = { variant: VariantOption; copies: string };

export function LabelForm({ options }: { options: VariantOption[] }) {
  const [lines, setLines] = useState<Line[]>([]);
  const [layout, setLayout] = useState("thermal-50x30");
  const [showPrice, setShowPrice] = useState(true);
  const total = lines.reduce((a, l) => a + Math.max(0, Math.min(500, Number.parseInt(l.copies, 10) || 0)), 0);

  function print() {
    const items = lines.map((l) => `${l.variant.id}*${Math.max(1, Math.min(500, Number.parseInt(l.copies, 10) || 1))}`).join(",");
    const q = new URLSearchParams({ layout, price: showPrice ? "1" : "0", items });
    window.open(`/print/labels?${q}`, "_blank", "noopener");
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <Card>
        <CardHeader>
          <CardTitle>Produk</CardTitle>
          <CardDescription>Jumlah label awal mengikuti stok outlet ini (maksimal 500 per produk).</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <VariantPicker options={options} exclude={new Set(lines.map((l) => l.variant.id))}
            onPick={(v) => setLines((ls) => [...ls, { variant: v, copies: String(Math.max(1, Math.min(500, Math.floor(Number(v.quantity)) || 1))) }])} />
          {lines.length === 0 ? (
            <EmptyState icon={PackageOpenIcon} title="Belum ada produk" description="Cari atau scan produk di atas." />
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                  <tr><th className="px-3 py-2 font-medium">Produk</th><th className="px-2 py-2 font-medium">Kode di label</th><th className="px-2 py-2 text-right font-medium">Harga</th><th className="px-2 py-2 font-medium">Jumlah label</th><th className="px-2 py-2"><span className="sr-only">Hapus</span></th></tr>
                </thead>
                <tbody>
                  {lines.map((l, i) => (
                    <tr key={l.variant.id} className="border-t">
                      <td className="px-3 py-1.5 font-medium">{l.variant.label}</td>
                      <td className="px-2 py-1.5 font-mono text-xs">{l.variant.barcode || l.variant.sku}</td>
                      <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{formatRupiah(l.variant.costPrice)}</td>
                      <td className="px-2 py-1.5">
                        <Input aria-label={`Jumlah label ${l.variant.label}`} inputMode="numeric" className="h-8 w-20" value={l.copies}
                          onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, copies: e.target.value.replace(/\D/g, "") } : x)))} />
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
        </CardContent>
      </Card>
      <div className="grid content-start gap-4">
        <Card>
          <CardContent className="grid gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor="l-layout">Ukuran label</Label>
              <select id="l-layout" value={layout} onChange={(e) => setLayout(e.target.value)} className={selectClass}>
                <option value="thermal-50x30">Printer label 50 × 30 mm</option>
                <option value="thermal-38x25">Printer label 38 × 25 mm</option>
                <option value="a4-3x8">Kertas A4, 3 × 8 label</option>
              </select>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="size-4 accent-primary" checked={showPrice} onChange={(e) => setShowPrice(e.target.checked)} /> Tampilkan harga
            </label>
            <p className="text-sm text-muted-foreground">{total} label</p>
          </CardContent>
        </Card>
        <Button type="button" disabled={lines.length === 0 || total === 0} onClick={print}><PrinterIcon /> Cetak label</Button>
      </div>
    </div>
  );
}
