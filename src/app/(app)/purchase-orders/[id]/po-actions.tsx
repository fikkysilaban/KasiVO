"use client";
import { useActionState, useState, useTransition } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { Loader2Icon, PackageCheckIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldError } from "@/components/shared/form-fields";
import { useActionToast } from "@/components/shared/action-toast";
import { changePurchaseOrderStatusAction, receivePurchaseOrderAction } from "@/modules/purchasing/actions";

type Item = { id: string; label: string; unit: string; left: string; unitCost: string };
const newKey = () => crypto.randomUUID();

export function PoStatusButton({ id, action, label, confirm, variant = "outline" }: { id: string; action: "order" | "cancel" | "close"; label: string; confirm?: string; variant?: "outline" | "default" | "destructive" }) {
  const [state, dispatch, pending] = useActionState(changePurchaseOrderStatusAction, null);
  useActionToast(state);
  return (
    <form action={dispatch} onSubmit={(e) => { if (confirm && !window.confirm(confirm)) e.preventDefault(); }}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="action" value={action} />
      <Button size="sm" variant={variant} disabled={pending}>{pending && <Loader2Icon className="animate-spin" />} {label}</Button>
    </form>
  );
}

/**
 * Goods receipt: defaults every line to the remaining quantity; set 0 for items that did not arrive.
 * The page remounts this form after each receipt (key), so the toast is shown from the call itself.
 */
export function ReceiveForm({ poId, items }: { poId: string; items: Item[] }) {
  const router = useRouter();
  const [pending, startPending] = useTransition();
  const [errors, setErrors] = useState<string[] | undefined>();
  const [rows, setRows] = useState(() => items.map((i) => ({ ...i, quantity: i.left, cost: i.unitCost })));
  const [note, setNote] = useState("");
  const [key] = useState(newKey);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const fd = new FormData();
    fd.set("purchaseOrderId", poId);
    fd.set("key", key);
    fd.set("note", note);
    fd.set("lines", JSON.stringify(rows.map((r) => ({ itemId: r.id, quantity: r.quantity || "0", unitCost: r.cost }))));
    startPending(async () => {
      try {
        const r = await receivePurchaseOrderAction(null, fd);
        setErrors(r?.fieldErrors?.lines);
        if (r?.ok) { toast.success(r.message); router.refresh(); } else toast.error(r?.message ?? "Terjadi kesalahan");
      } catch {
        toast.error("Koneksi terputus. Coba simpan lagi; penerimaan tidak akan tercatat dua kali.");
      }
    });
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><PackageCheckIcon className="size-4" /> Terima barang</CardTitle>
        <CardDescription>Isi jumlah yang benar-benar datang. Isi 0 untuk barang yang belum datang. Stok dan harga modal rata-rata diperbarui otomatis.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="grid gap-4" noValidate>
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                <tr><th className="px-3 py-2 font-medium">Produk</th><th className="px-2 py-2 text-right font-medium">Sisa pesanan</th><th className="px-2 py-2 font-medium">Diterima</th><th className="px-2 py-2 font-medium">Harga beli / unit</th></tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.id} className="border-t">
                    <td className="px-3 py-1.5 font-medium">{r.label}</td>
                    <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{Number(r.left).toLocaleString("id-ID")} {r.unit}</td>
                    <td className="px-2 py-1.5"><Input aria-label={`Diterima ${r.label}`} inputMode="decimal" className="h-8 w-24" value={r.quantity} onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)))} /></td>
                    <td className="px-2 py-1.5"><Input aria-label={`Harga beli diterima ${r.label}`} inputMode="numeric" className="h-8 w-32" value={r.cost} onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, cost: e.target.value } : x)))} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <FieldError errors={errors} />
          <div className="grid gap-1.5">
            <Label htmlFor="rcv-note">Catatan penerimaan (opsional)</Label>
            <Input id="rcv-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Contoh: surat jalan SJ-0912" />
          </div>
          <Button type="submit" className="justify-self-end" disabled={pending}>{pending && <Loader2Icon className="animate-spin" />} Simpan penerimaan</Button>
        </form>
      </CardContent>
    </Card>
  );
}
