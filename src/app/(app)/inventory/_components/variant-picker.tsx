"use client";
import { useMemo, useRef, useState } from "react";
import { ScanBarcodeIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { qty } from "./format";

export type VariantOption = { id: string; label: string; sku: string; barcode: string; unit: string; quantity: string; costPrice: string };

/** Search by name/SKU, or scan a barcode and press Enter: an exact barcode or SKU match is added at once. */
export function VariantPicker({ options, exclude, onPick }: { options: VariantOption[]; exclude: Set<string>; onPick: (v: VariantOption) => void }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLInputElement>(null);
  const matches = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    return options.filter((o) => !exclude.has(o.id) && (o.label.toLowerCase().includes(s) || o.sku.toLowerCase().includes(s) || o.barcode === q.trim())).slice(0, 8);
  }, [q, options, exclude]);

  const pick = (v: VariantOption) => {
    onPick(v);
    setQ("");
    setActive(0);
    ref.current?.focus();
  };

  return (
    <div className="relative">
      <ScanBarcodeIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        ref={ref}
        value={q}
        role="combobox"
        aria-expanded={open && matches.length > 0}
        aria-controls="variant-picker-list"
        aria-label="Cari atau scan produk"
        placeholder="Cari nama atau SKU, atau scan barcode lalu Enter"
        className="pl-9"
        onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(0); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, matches.length - 1)); }
          if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
          if (e.key === "Enter") {
            e.preventDefault();
            const code = q.trim();
            const exact = options.find((o) => !exclude.has(o.id) && (o.barcode === code || o.sku.toLowerCase() === code.toLowerCase()));
            const v = exact ?? matches[active];
            if (v) pick(v);
          }
          if (e.key === "Escape") setOpen(false);
        }}
      />
      {open && matches.length > 0 && (
        <ul id="variant-picker-list" role="listbox" className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-md border bg-popover p-1 shadow-md">
          {matches.map((m, i) => (
            <li key={m.id} role="option" aria-selected={i === active}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(m)}
                className={cn("flex w-full items-center justify-between gap-3 rounded px-2 py-1.5 text-left text-sm", i === active && "bg-accent")}>
                <span>
                  <span className="font-medium">{m.label}</span>
                  <span className="ml-2 text-xs text-muted-foreground">{m.sku}</span>
                </span>
                <span className="text-xs text-muted-foreground">Stok {qty(m.quantity)} {m.unit}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
