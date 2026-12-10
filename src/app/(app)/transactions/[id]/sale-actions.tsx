"use client";
import { useState, useTransition } from "react";
import { Loader2Icon, RotateCcwIcon, BanIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldError, selectClass, textareaClass } from "@/components/shared/form-fields";
import { refundSaleAction, voidSaleAction } from "@/modules/sales/actions";
import { PAYMENT_METHODS } from "@/modules/sales/schemas";

type Item = { id: string; label: string; left: string };

export function SaleActions({ saleId, canVoid, canRefund, items, defaultMethod }: { saleId: string; canVoid: boolean; canRefund: boolean; items: Item[]; defaultMethod: keyof typeof PAYMENT_METHODS }) {
  const [mode, setMode] = useState<"void" | "refund" | null>(null);
  return (
    <Card>
      <CardHeader><CardTitle>Koreksi transaksi</CardTitle></CardHeader>
      <CardContent className="grid gap-3">
        <div className="flex gap-2">
          {canVoid && <Button variant={mode === "void" ? "destructive" : "outline"} size="sm" onClick={() => setMode(mode === "void" ? null : "void")}><BanIcon /> Batalkan</Button>}
          {canRefund && <Button variant={mode === "refund" ? "default" : "outline"} size="sm" onClick={() => setMode(mode === "refund" ? null : "refund")}><RotateCcwIcon /> Refund</Button>}
        </div>
        {mode === "void" && <VoidForm saleId={saleId} />}
        {mode === "refund" && <RefundForm saleId={saleId} items={items} defaultMethod={defaultMethod} onDone={() => setMode(null)} />}
      </CardContent>
    </Card>
  );
}

function VoidForm({ saleId }: { saleId: string }) {
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<string[] | undefined>();
  const [pending, start] = useTransition();
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!window.confirm("Batalkan transaksi ini? Stok akan dikembalikan dan tindakan ini tidak bisa diurungkan.")) return;
    const fd = new FormData();
    fd.set("saleId", saleId);
    fd.set("reason", reason);
    // Called directly (not as a form action) so the toast still shows after this card disappears.
    start(async () => {
      const r = await voidSaleAction(null, fd);
      setErrors(r?.fieldErrors?.reason);
      if (r?.ok) toast.success(r.message); else if (r?.message) toast.error(r.message);
    });
  }
  return (
    <form onSubmit={submit} className="grid gap-2" noValidate>
      <Label htmlFor="void-reason">Alasan pembatalan</Label>
      <textarea id="void-reason" value={reason} onChange={(e) => setReason(e.target.value)} className={textareaClass} placeholder="Contoh: salah input pesanan" />
      <FieldError errors={errors} />
      <Button type="submit" variant="destructive" disabled={pending}>{pending && <Loader2Icon className="animate-spin" />} Batalkan transaksi</Button>
    </form>
  );
}

function RefundForm({ saleId, items, defaultMethod, onDone }: { saleId: string; items: Item[]; defaultMethod: keyof typeof PAYMENT_METHODS; onDone: () => void }) {
  const [qty, setQty] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const [method, setMethod] = useState<string>(defaultMethod);
  const [restock, setRestock] = useState(true);
  const [key] = useState(() => crypto.randomUUID());
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [pending, start] = useTransition();
  const refundable = items.filter((i) => Number(i.left) > 0);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const chosen = Object.entries(qty).filter(([, v]) => v.trim() && Number(v.replace(",", ".")) > 0).map(([saleItemId, quantity]) => ({ saleItemId, quantity }));
    if (!window.confirm("Proses refund? Tindakan ini tidak bisa diurungkan.")) return;
    start(async () => {
      const r = await refundSaleAction({ saleId, idempotencyKey: key, reason, method, restock, items: chosen });
      setErrors(r?.fieldErrors ?? {});
      if (r?.ok) { toast.success(r.message); onDone(); } else if (r?.message) toast.error(r.message);
    });
  }

  return (
    <form onSubmit={submit} className="grid gap-3" noValidate>
      <div className="grid gap-2">
        {refundable.map((i) => (
          <div key={i.id} className="flex items-center gap-2 text-sm">
            <span className="flex-1">{i.label}<span className="block text-xs text-muted-foreground">Sisa {i.left}</span></span>
            <Input aria-label={`Jumlah refund ${i.label}`} inputMode="decimal" className="h-8 w-20" placeholder="0" value={qty[i.id] ?? ""} onChange={(e) => setQty((q) => ({ ...q, [i.id]: e.target.value }))} />
            <Button type="button" size="sm" variant="ghost" onClick={() => setQty((q) => ({ ...q, [i.id]: i.left }))}>Semua</Button>
          </div>
        ))}
        <FieldError errors={errors.items} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="refund-method">Dikembalikan lewat</Label>
        <select id="refund-method" value={method} onChange={(e) => setMethod(e.target.value)} className={selectClass}>
          {Object.entries(PAYMENT_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={restock} onChange={(e) => setRestock(e.target.checked)} className="size-4 accent-primary" />
        Kembalikan barang ke stok
      </label>
      <div className="grid gap-1.5">
        <Label htmlFor="refund-reason">Alasan</Label>
        <textarea id="refund-reason" value={reason} onChange={(e) => setReason(e.target.value)} className={textareaClass} placeholder="Contoh: barang cacat" />
        <FieldError errors={errors.reason} />
      </div>
      <Button type="submit" disabled={pending}>{pending && <Loader2Icon className="animate-spin" />} Proses refund</Button>
    </form>
  );
}
