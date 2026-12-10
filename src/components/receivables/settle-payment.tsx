"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { HandCoinsIcon, Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { formatRupiah } from "@/lib/money";
import { PAYMENT_METHODS } from "@/modules/sales/schemas";
import { recordSalePaymentAction } from "@/modules/receivables/actions";

type Method = keyof typeof PAYMENT_METHODS;
const newKey = () => crypto.randomUUID();
const digits = (v: string) => Number(v.replace(/[^\d]/g, "") || 0);

/** "Terima pembayaran" for a pay-later sale. Cash goes into the receiver's open shift. */
export function SettlePayment({ saleId, number, due, customerName, size = "sm" }: { saleId: string; number: string; due: string; customerName?: string | null; size?: "sm" | "default" }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [method, setMethod] = useState<Method>("CASH");
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [key, setKey] = useState(newKey);
  const [pending, startTransition] = useTransition();
  const dueNum = Math.round(Number(due));
  const value = amount ? digits(amount) : 0;

  function submit() {
    startTransition(async () => {
      try {
        const r = await recordSalePaymentAction({ saleId, idempotencyKey: key, method, amount: String(value), reference: reference || undefined });
        if (!r.ok) { toast.error(r.message); return; }
        toast.success(r.remaining && Number(r.remaining) > 0 ? `Pembayaran ${formatRupiah(r.amount)} dicatat. Sisa ${formatRupiah(r.remaining)}` : `Pembayaran ${formatRupiah(r.amount)} dicatat. Lunas.`);
        setOpen(false); setAmount(""); setReference(""); setKey(newKey());
        router.refresh();
      } catch {
        toast.error("Koneksi terputus. Coba simpan lagi; pembayaran tidak akan tercatat dua kali.");
      }
    });
  }

  return (
    <Sheet open={open} onOpenChange={(o) => !pending && setOpen(o)}>
      <SheetTrigger asChild>
        <Button size={size} variant="outline"><HandCoinsIcon /> Terima pembayaran</Button>
      </SheetTrigger>
      <SheetContent side="right" className="w-full sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Terima pembayaran</SheetTitle>
          <SheetDescription>{number}{customerName ? ` · ${customerName}` : ""} · Sisa tagihan {formatRupiah(due)}</SheetDescription>
        </SheetHeader>
        <form className="grid gap-4 px-4 pb-6" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Metode pembayaran">
            {(Object.keys(PAYMENT_METHODS) as Method[]).map((m) => (
              <button key={m} type="button" role="radio" aria-checked={method === m} onClick={() => setMethod(m)}
                className={cn("rounded-md border px-2.5 py-1.5 text-sm", method === m ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent")}>
                {PAYMENT_METHODS[m]}
              </button>
            ))}
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`settle-${saleId}`}>Nominal dibayar</Label>
            <Input id={`settle-${saleId}`} inputMode="numeric" className="h-11 text-lg" placeholder={String(dueNum)} value={amount} autoFocus onChange={(e) => setAmount(e.target.value)} />
            <Button type="button" size="sm" variant="outline" className="justify-self-start" onClick={() => setAmount(String(dueNum))}>Lunasi {formatRupiah(due)}</Button>
            {value > dueNum && <p className="text-xs text-destructive">Nominal melebihi sisa tagihan.</p>}
          </div>
          {method !== "CASH" && (
            <div className="grid gap-2">
              <Label htmlFor={`settle-ref-${saleId}`}>No. referensi</Label>
              <Input id={`settle-ref-${saleId}`} placeholder="Opsional" maxLength={100} value={reference} onChange={(e) => setReference(e.target.value)} />
            </div>
          )}
          {method === "CASH" && <p className="text-xs text-muted-foreground">Uang tunai masuk ke laci shift Anda yang sedang dibuka.</p>}
          <Button type="submit" size="lg" disabled={pending || value <= 0 || value > dueNum}>
            {pending && <Loader2Icon className="animate-spin" />} Simpan pembayaran
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}
