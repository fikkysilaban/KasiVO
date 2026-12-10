"use client";
import { useActionState, useMemo, useState, startTransition } from "react";
import Link from "next/link";
import { Loader2Icon, PlusIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { FieldError, TextField, selectClass, textareaClass } from "@/components/shared/form-fields";
import { useActionToast } from "@/components/shared/action-toast";
import { saveProductAction } from "@/modules/catalog/actions";
import { cn } from "@/lib/utils";

export type ProductFormValue = {
  id?: string;
  name: string;
  categoryId: string;
  description: string;
  unit: string;
  status: "ACTIVE" | "INACTIVE" | "ARCHIVED";
  trackStock: boolean;
  allowNegativeStock: boolean;
  taxable: boolean;
  hasVariants: boolean;
  reorderPoint: string;
  options: { name: string; values: string[] }[];
  variants: VariantRow[];
};
type VariantRow = { id?: string; values: string[]; sku: string; barcode: string; costPrice: string; sellingPrice: string; isActive: boolean; stock?: string | null };
type OptionDraft = { name: string; valuesText: string };

const EMPTY_ROW: VariantRow = { values: [], sku: "", barcode: "", costPrice: "", sellingPrice: "", isActive: true };

const splitValues = (t: string) => [...new Set(t.split(",").map((v) => v.trim()).filter(Boolean))];

function combinations(options: { values: string[] }[]): string[][] {
  if (!options.length || options.some((o) => !o.values.length)) return [];
  return options.reduce<string[][]>((acc, o) => acc.flatMap((prev) => o.values.map((v) => [...prev, v])), [[]]);
}

export function ProductForm({
  initial, categories, units, canViewCost,
}: { initial: ProductFormValue; categories: { id: string; name: string }[]; units: readonly string[]; canViewCost: boolean }) {
  const [state, dispatch, pending] = useActionState(saveProductAction, null);
  useActionToast(state);
  const fe = state?.fieldErrors;
  const isEdit = Boolean(initial.id);

  const [hasVariants, setHasVariants] = useState(initial.hasVariants);
  const [trackStock, setTrackStock] = useState(initial.trackStock);
  const [single, setSingle] = useState<VariantRow>(initial.hasVariants ? EMPTY_ROW : initial.variants[0] ?? EMPTY_ROW);
  const [options, setOptions] = useState<OptionDraft[]>(
    initial.options.length ? initial.options.map((o) => ({ name: o.name, valuesText: o.values.join(", ") })) : [{ name: "Ukuran", valuesText: "" }],
  );
  // Variant rows keyed by their option values, so edits survive option changes.
  const [rows, setRows] = useState<Record<string, VariantRow>>(() =>
    Object.fromEntries((initial.hasVariants ? initial.variants : []).map((v) => [v.values.join("|"), v])),
  );

  const parsedOptions = useMemo(() => options.map((o) => ({ name: o.name.trim(), values: splitValues(o.valuesText) })), [options]);
  const combos = useMemo(() => combinations(parsedOptions), [parsedOptions]);
  const gridRows = combos.map((values) => rows[values.join("|")] ?? { ...EMPTY_ROW, values });
  const removedExisting = isEdit
    ? initial.variants.filter((v) => v.id && v.isActive && hasVariants && !combos.some((c) => c.join("|") === v.values.join("|")))
    : [];

  const updateRow = (values: string[], patch: Partial<VariantRow>) => {
    const key = values.join("|");
    setRows((r) => ({ ...r, [key]: { ...(r[key] ?? { ...EMPTY_ROW, values }), ...patch } }));
  };
  const fillAll = (field: "sellingPrice" | "costPrice") => {
    const first = gridRows[0]?.[field];
    if (!first) return;
    setRows((r) => {
      const next = { ...r };
      for (const g of gridRows) next[g.values.join("|")] = { ...g, [field]: first };
      return next;
    });
  };

  const variantsJson = JSON.stringify(
    (hasVariants ? gridRows : [{ ...single, values: [] }]).map(({ id, values, sku, barcode, costPrice, sellingPrice, isActive }) => ({
      id, values, sku, barcode, costPrice: canViewCost ? costPrice || "0" : "0", sellingPrice, isActive,
    })),
  );
  const optionsJson = JSON.stringify(hasVariants ? parsedOptions : []);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    // Do not reset the form on validation errors: dispatch without React's form-action reset.
    startTransition(() => dispatch(fd));
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-6 lg:grid-cols-[1fr_320px]">
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      <input type="hidden" name="hasVariants" value={String(hasVariants)} />
      <input type="hidden" name="options" value={optionsJson} />
      <input type="hidden" name="variants" value={variantsJson} />

      <div className="grid content-start gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Informasi produk</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <TextField label="Nama produk" name="name" defaultValue={initial.name} placeholder="Contoh: Kopi Susu Gula Aren" errors={fe?.name} />
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="f-categoryId">Kategori</Label>
                <select id="f-categoryId" name="categoryId" defaultValue={initial.categoryId} className={selectClass}>
                  <option value="">Tanpa kategori</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <p className="text-xs text-muted-foreground">
                  Kelola di <Link href="/products/categories" className="underline">Kategori</Link>
                </p>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="f-unit">Satuan</Label>
                <select id="f-unit" name="unit" defaultValue={initial.unit} className={selectClass}>
                  {units.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="f-description">Deskripsi (opsional)</Label>
              <textarea id="f-description" name="description" defaultValue={initial.description} className={textareaClass} />
              <FieldError errors={fe?.description} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Harga & varian</CardTitle>
            <CardDescription>
              {isEdit ? "Perubahan harga dicatat di riwayat harga." : "Pilih apakah produk punya varian seperti ukuran atau rasa."}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {!isEdit && (
              <div className="inline-flex w-fit rounded-md border p-0.5 text-sm" role="radiogroup" aria-label="Jenis produk">
                {[false, true].map((v) => (
                  <button key={String(v)} type="button" role="radio" aria-checked={hasVariants === v} onClick={() => setHasVariants(v)}
                    className={cn("rounded px-3 py-1.5", hasVariants === v ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>
                    {v ? "Dengan varian" : "Tanpa varian"}
                  </button>
                ))}
              </div>
            )}

            {!hasVariants ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <PriceInput label="Harga jual" value={single.sellingPrice} onChange={(v) => setSingle({ ...single, sellingPrice: v })} />
                {canViewCost && <PriceInput label="Harga beli / modal" value={single.costPrice} onChange={(v) => setSingle({ ...single, costPrice: v })} />}
                <div className="grid gap-1.5">
                  <Label htmlFor="single-sku">SKU</Label>
                  <Input id="single-sku" value={single.sku} onChange={(e) => setSingle({ ...single, sku: e.target.value })} placeholder="Otomatis jika kosong" />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="single-barcode">Barcode (opsional)</Label>
                  <Input id="single-barcode" value={single.barcode} onChange={(e) => setSingle({ ...single, barcode: e.target.value })} placeholder="Scan atau ketik" />
                </div>
              </div>
            ) : (
              <div className="grid gap-4">
                {options.map((o, i) => (
                  <div key={i} className="grid gap-2 sm:grid-cols-[160px_1fr_auto] sm:items-end">
                    <div className="grid gap-1.5">
                      <Label htmlFor={`opt-name-${i}`}>Nama opsi {i + 1}</Label>
                      <Input id={`opt-name-${i}`} value={o.name} onChange={(e) => setOptions(options.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder="Ukuran" />
                    </div>
                    <div className="grid gap-1.5">
                      <Label htmlFor={`opt-values-${i}`}>Nilai (pisahkan dengan koma)</Label>
                      <Input id={`opt-values-${i}`} value={o.valuesText} onChange={(e) => setOptions(options.map((x, j) => (j === i ? { ...x, valuesText: e.target.value } : x)))} placeholder="S, M, L" />
                    </div>
                    {options.length > 1 && !(isEdit && i < initial.options.length) && (
                      <Button type="button" variant="ghost" size="icon" aria-label="Hapus opsi" onClick={() => setOptions(options.filter((_, j) => j !== i))}>
                        <Trash2Icon />
                      </Button>
                    )}
                  </div>
                ))}
                {options.length < 2 && !(isEdit && initial.options.length >= 1 && initial.variants.length > 0) && (
                  <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => setOptions([...options, { name: "Warna", valuesText: "" }])}>
                    <PlusIcon /> Tambah opsi kedua
                  </Button>
                )}
                {isEdit && <p className="text-xs text-muted-foreground">Nilai lama tidak bisa diganti namanya. Tambah nilai baru dengan koma; menghapus nilai akan menonaktifkan variannya.</p>}

                {combos.length === 0 ? (
                  <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">Isi nilai opsi untuk membuat daftar varian.</p>
                ) : combos.length > 60 ? (
                  <Alert variant="destructive"><AlertDescription>Maksimal 60 varian per produk. Saat ini {combos.length} kombinasi.</AlertDescription></Alert>
                ) : (
                  <div className="overflow-x-auto rounded-md border">
                    <table className="w-full text-sm">
                      <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                        <tr>
                          <th className="px-3 py-2 font-medium">Varian</th>
                          <th className="px-2 py-2 font-medium">
                            Harga jual <button type="button" className="ml-1 text-primary underline" onClick={() => fillAll("sellingPrice")}>samakan</button>
                          </th>
                          {canViewCost && (
                            <th className="px-2 py-2 font-medium">
                              Harga beli <button type="button" className="ml-1 text-primary underline" onClick={() => fillAll("costPrice")}>samakan</button>
                            </th>
                          )}
                          <th className="px-2 py-2 font-medium">SKU</th>
                          <th className="px-2 py-2 font-medium">Barcode</th>
                          <th className="px-2 py-2 font-medium">Aktif</th>
                        </tr>
                      </thead>
                      <tbody>
                        {gridRows.map((r) => (
                          <tr key={r.values.join("|")} className="border-t">
                            <td className="whitespace-nowrap px-3 py-1.5 font-medium">{r.values.join(" / ")}</td>
                            <td className="px-2 py-1.5"><Input aria-label={`Harga jual ${r.values.join(" / ")}`} inputMode="numeric" className="h-8 min-w-24" value={r.sellingPrice} onChange={(e) => updateRow(r.values, { sellingPrice: e.target.value })} /></td>
                            {canViewCost && <td className="px-2 py-1.5"><Input aria-label={`Harga beli ${r.values.join(" / ")}`} inputMode="numeric" className="h-8 min-w-24" value={r.costPrice} onChange={(e) => updateRow(r.values, { costPrice: e.target.value })} /></td>}
                            <td className="px-2 py-1.5"><Input aria-label={`SKU ${r.values.join(" / ")}`} className="h-8 min-w-24" value={r.sku} placeholder="Otomatis" onChange={(e) => updateRow(r.values, { sku: e.target.value })} /></td>
                            <td className="px-2 py-1.5"><Input aria-label={`Barcode ${r.values.join(" / ")}`} className="h-8 min-w-24" value={r.barcode} onChange={(e) => updateRow(r.values, { barcode: e.target.value })} /></td>
                            <td className="px-2 py-1.5 text-center"><input type="checkbox" aria-label={`Aktif ${r.values.join(" / ")}`} className="size-4 accent-primary" checked={r.isActive} onChange={(e) => updateRow(r.values, { isActive: e.target.checked })} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {removedExisting.length > 0 && (
                  <p className="text-xs text-warning">
                    {removedExisting.length} varian lama akan dinonaktifkan: {removedExisting.map((v) => v.values.join(" / ")).join(", ")}
                  </p>
                )}
              </div>
            )}
            <FieldError errors={fe?.variants ?? fe?.options} />
            <p className="text-xs text-muted-foreground">Tulis harga tanpa titik atau dengan format Rupiah, contoh 15000 atau 15.000.</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid content-start gap-6">
        <Card>
          <CardHeader><CardTitle>Status & stok</CardTitle></CardHeader>
          <CardContent className="grid gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor="f-status">Status</Label>
              <select id="f-status" name="status" defaultValue={initial.status} className={selectClass}>
                <option value="ACTIVE">Aktif (dijual di kasir)</option>
                <option value="INACTIVE">Nonaktif</option>
                <option value="ARCHIVED">Diarsipkan</option>
              </select>
            </div>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="trackStock" checked={trackStock} onChange={(e) => setTrackStock(e.target.checked)} className="mt-0.5 size-4 accent-primary" />
              <span>Lacak stok<span className="block text-xs text-muted-foreground">Matikan untuk jasa atau menu yang dibuat saat dipesan.</span></span>
            </label>
            {trackStock && (
              <>
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" name="allowNegativeStock" defaultChecked={initial.allowNegativeStock} className="mt-0.5 size-4 accent-primary" />
                  <span>Boleh jual saat stok habis</span>
                </label>
                <TextField label="Batas stok minimum" name="reorderPoint" defaultValue={initial.reorderPoint} inputMode="decimal" hint="Muncul sebagai peringatan stok menipis. 0 = tidak ada." errors={fe?.reorderPoint} />
              </>
            )}
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="taxable" defaultChecked={initial.taxable} className="mt-0.5 size-4 accent-primary" />
              <span>Kena pajak<span className="block text-xs text-muted-foreground">Mengikuti pengaturan pajak outlet.</span></span>
            </label>
            {isEdit && trackStock && (
              <p className="rounded-md bg-muted p-3 text-xs text-muted-foreground">Jumlah stok diubah lewat menu Inventori (stok masuk, keluar, atau stok opname), bukan dari sini.</p>
            )}
          </CardContent>
        </Card>
        <div className="flex gap-2">
          <Button type="submit" disabled={pending || (hasVariants && (combos.length === 0 || combos.length > 60))} className="flex-1">
            {pending && <Loader2Icon className="animate-spin" />}
            {pending ? "Menyimpan..." : isEdit ? "Simpan perubahan" : "Simpan produk"}
          </Button>
          <Button type="button" variant="outline" asChild><Link href="/products">Batal</Link></Button>
        </div>
      </div>
    </form>
  );
}

function PriceInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const id = `f-${label.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-muted-foreground">Rp</span>
        <Input id={id} inputMode="numeric" className="pl-9" value={value} onChange={(e) => onChange(e.target.value)} placeholder="0" />
      </div>
    </div>
  );
}
